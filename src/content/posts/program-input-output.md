---
title: 程序的输入输出
description: 从文件描述符表、进程继承与重定向讲起，梳理 Linux 进程标准输入输出实现与 mmap 匿名映射用法。
pubDate: '2026-09-30'
category: 技术
tags:
- Linux
- IO
- 系统调用
cover: signal
---

## 文件描述符
### 概述
File descriptor(fd),文件描述符。进程有一个文件描述符表内有各个描述符的对应关系:
```c
进程
└── 文件描述符表
     0 → 某个内核对象
     1 → 某个内核对象
     2 → 某个内核对象
     3 → 某个内核对象
     ...
```
我们可以(在C语言中)使用open()函数打开文件来创建文件描述符方便对文件进行操作，例如`int fd=open("test.txt", O_RDONLY)`
通常常见(Unix/Linux...)描述符约定俗成为:
```c
0 -> 标准输入
1 -> 标准输出
2 -> 标准错误输出
```
### 系统启动时进程的创建
在进程创建时，父进程会直接提供(继承)给子进程文件描述符。
我们的程序通常由Shell或者socat等程序作为父进程通过`fork(),clone(),clone3`机制创建子进程或者通过`execve()`使进程加载并运行新的程序，**内核通常不直接创建进程(PID 1和2除外)而只负责提供创建进程所需要的机制**(分配`task_struct`,PID,复制/共享内存以及文件描述符等资源，将新进程加入调度)。系统启动时会由内核启动`PID 1`，通常是systemd或者init,内核线程由kthreadd,`PID 2`，创建，父进程可追溯到内核。也就是说在内核启动后会拉起systemd来拉起其余软件，过程中systemd扮演父进程的角色来向内核申请操作
我们通常使用`systemctl`来创建服务等便是通过其来向`systemd`通讯完成的。systemd会根据unit文件进行`fork/exec`操作
- 交互式终端下，进程的标准输入输出(stdin,stdout,stderr)在fd表里通常指向同一 tty 对象（重定向或管道时各自独立）
经典的进程树:
```c
systemd(1)
├─ sshd
│  └─ sshd
│     └─ bash
│        └─ socat
│           └─ 子进程
├─ cron
└─ nginx
```
### 进程输入输出的实现
所以进程在启动的时候便会继承下来一系列文件描述符用于调用，而标准输入输出便是通过类子进程(elf file)与父进程(shell)之间(通过内核)通讯来完成的也就是:
```c
stdout
 ↓
fd 1
 ↓
内核
 ↓
terminal
```
利用这个原理我们可以利用`dup2()`将标准输出指向文件，Unix也是利用了这个原理实现的管道功能
```c
read(0, buf, 100)
      ↓
libc封装
      ↓
syscall
      ↓
进入Linux内核
      ↓
检查当前进程的fd表
      ↓
fd = 0
      ↓
找到对应 struct file
      ↓
调用对应对象的 read 操作
      ↓
终端驱动
      ↓
获取输入数据
      ↓
拷贝到用户空间 buf
      ↓
返回读取字节数
```
## 网络应用输入
使用pwntools发送给read函数时函数按量取，剩余的数据会在下一次读取载入(但通常使用两次或多次send发送，更为可控)
## mmap()
mmap是用于创建映射的系统调用，作为加载器的核心实现，也可以用于创建映射覆盖来对段进行修改。
匿名映射指的是不挂载任何文件的映射，参数举例:
```asm
    addr   = NULL           让内核自己挑一块空闲地址（所以每次地址都不一样）
    length = 0x1000        要一页，4096 字节
    prot   = 7             PROT_READ(1) | PROT_WRITE(2) | PROT_EXEC(4)
    flags  = 0x22          MAP_PRIVATE(0x02) | MAP_ANONYMOUS(0x20)
    fd     = -1            匿名映射，必须给 -1
    offset = 0             匿名时被忽略
```
> 在 amd64 中使用 syscall 调用 mmap() 的时候第四个参数通过 r10 传递而非 rcx。mmap 的系统调用号是 9。
