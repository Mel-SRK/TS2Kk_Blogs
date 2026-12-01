---
title: Canary栈保护
description: 分析 Linux 栈 Canary 保护流程、%fs:0x28 与线程局部存储（TLS）实测现象及不同服务模型下的爆破边界。
pubDate: '2026-01-01'
category: 技术
tags:
- Linux
- 保护机制
- Canary
- PWN
cover: desk
---

## 原理
在函数栈帧的局部变量与RBP之间插入随机生成的数值判断是否被篡改以检测是否有溢出
### 调用流程
函数进入:程序从特定寄存器(64 位 Linux 为 `%fs:0x28`，32 位 Linux 为 `%gs:0x14`)中读取一个随机值压入栈中
函数执行:进行正常的读写操作
函数退出:在跳转到返回地址之前对比栈中的随机值与原值是否一致
- 一致正常返回
- 不一致触发异常`__stack_chk_fail`

## Canary 存在哪:%fs 与 TLS
上面说的「特定寄存器」是 %fs。内核为每个线程准备一块线程局部存储(TLS)，%fs 指向这块区域的基址，fs:0 处存的是它自己的地址(glibc tcbhead 的第一个字段 tcb)，线程私有的东西都挂在这个基址附近。
canary 就在 fs:0x28(十进制 40)这个位置，也就是 glibc 里的 stack_guard。函数入口那句 `movq %fs:0x28, %rax` 是取值，紧跟的 `movq %rax, -0x8(%rbp)` 才是压进栈帧。

实测(glibc 2.44):
```sh
主线程  canary=0xdb0b48d312541b00  fsbase=0x7f9d49f1f780  &tvar=0x7f9d49f1f778
线程A  canary=0xdb0b48d312541b00  fsbase=0x7f9d49bff6c0  &tvar=0x7f9d49bff6b8
线程B  canary=0xdb0b48d312541b00  fsbase=0x7f9d493fe6c0  &tvar=0x7f9d493fe6b8
```
`tvar` 是个 `__thread` 变量，地址跟着线程走，落在基址下方 8 字节处。两个现象:

- 每个线程的基址不同，三者的 canary 却一模一样。glibc 在启动时定一个值，往每个线程的 TCB 里复制的都是它。所以「每个栈帧 canary 相同」的完整说法是:同一进程内所有线程共用一个值，换进程才变(两次运行分别是 0xdb0b... 和 0x8666...)
- 于是「能不能反复爆 canary」看的是服务模型会不会换进程，跟换不换线程没关系，就是下面那张表的意思

顺带两个后续话题:`__thread` 变量靠 %fs 相对寻址定位；%fs 基址由内核在创建线程时设好(用户态用 `arch_prctl(ARCH_SET_FS)`)。绕过 canary 本身用不上这些，但知道它从哪来，以后看多线程程序的汇编不会懵。

## 特性
32位操作系统下Canary通常为4字节，64位下为8字节。防止被`printf`，`strcpy`等字符串函数泄露最低字节通常为0x00截断符，Canary的生成在程序加载的初始阶段完成，所以程序的每个栈帧的canary是同一个
Canary的值不一定会在crash后变化:

| 服务模型                          | Canary | PIE base | 能不能反复爆？                          |
| ----------------------------- | ------ | -------- | -------------------------------- |
| 每次 `exec` 新进程                 | 变      | 变        | 通常不行                             |
| 父进程持续 `fork`                  | 不变     | 不变       | 可以                               |
| 同一进程处理多个请求，但不 crash           | 不变     | 不变       | 理论上可以利用信息泄露等方式处理                 |
| crash 后由 supervisor 重新 `exec` | 变      | 变        | 经典 byte-by-byte crash oracle 不成立 |

编译开关：
- `gcc -fno-stack-protector`：禁用保护。
    
- `gcc -fstack-protector`：为包含 `alloca` 或超过 8 字节缓冲区的函数启用。
    
- `gcc -fstack-protector-all`：为所有函数启用。
