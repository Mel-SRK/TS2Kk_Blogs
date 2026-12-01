---
title: 栈
description: 图解 Linux 进程虚拟内存与函数栈帧布局，梳理 call/leave/ret 指令流程与 AMD64 16 字节栈对齐要求。
pubDate: '2026-01-01'
category: 技术
tags:
- Linux
- 栈
- ABI
cover: notebook
---

## 虚拟内存布局
现代操作系统中每个进程都有一个独立连续的虚拟地址空间，空间按页(4k)与物理内存一一对应，按需分配。用户态程序基本只能接触到自己的虚拟地址空间，对内存的操作多数时候也是对虚拟内存的操作。
下面为Linux的虚拟内存空间结构:

<img src="../../images/posts/stack-virtual-memory.png" alt="Linux虚拟地址空间结构" width="479" height="773" loading="lazy" decoding="async">

- kernel space为内存映射
- stack为进程的栈内存
- dynamic link libraries为动态链接库的内存映射
- heap为堆内存
- ELF为可执行文件的内存映射
- GAP为空白内存(仅地址为被使用)
---
栈(Stack)用于存放局部变量`char buf[16];`,函数参数，函数调用时的返回地址以及寄存器的临时值。栈的地址由高向低生长
- 栈帧(Stack Frame)每个函数执行时在栈上开辟的独立空间，函数执行结束后栈帧也会自动释放
- 压栈(push)和出栈(pop)是栈的两种操作，遵循先进后出

<img src="../../images/posts/stack-frame-layout.png" alt="函数栈帧内存布局示意图" width="528" height="397" loading="lazy" decoding="async">

RBP保存有上一栈的RBP地址
函数结束时会先执行 `leave` 释放当前栈帧（将 RSP 恢复为 RBP 并弹出原 RBP），再执行 `ret` 返回
AMD64 架构下，函数栈空间的开辟与销毁遵循 [调用约定](../calling-conventions/)（System V AMD64 ABI）。一个栈帧通常由主调函数压入参数开始，直到被回收

---
### 执行call指令时:
1. 保存返回地址(将当前函数作为RIP压入栈中)，RSP的值减小8字节(给返回地址的)
2. 控制流转移，RIP被设置为调用函数的第一条指令地址
### 开辟新栈帧:

<img src="../../images/posts/stack-func-call.gif" alt="开辟动画" width="978" height="478" loading="lazy" decoding="async">

```asm
push rbp            ; 将调用者的 RBP（栈底指针）压入栈中保存，RSP - 8
mov rbp, rsp        ; 将当前 RSP 的值赋给 RBP，建立当前函数的栈底
sub rsp, 0x20       ; 将 RSP 减去 32 字节，为局部变量和临时空间预留空间
```
- 由于ABI要求，call执行前必须保持16字节对齐(函数入口处 rsp+8 是 16 的倍数)。不满足时被调函数里的 movaps/movdqa 会直接 SIGSEGV，ROP 链逻辑正确却一进函数就崩，先查这里，解法是在链上多塞一个 ret gadget 把 rsp 挪 8 字节
- 栈的开辟在硬件层面体现在寄存器RSP的数值减小
### 栈空间的使用:
通过RBP的负偏移进行访问

| low  | Local Variables |
| ---- | --------------- |
|      | Saved RBP       |
| high | Return address  |
## 栈的清理与销毁
### 栈的维护方式
主函数将参数压入栈中后调用被调函数体，返回时需将压栈的参数全部弹出来恢复栈到调用前的状态。该清理过程可由主调函数完成也可由被调函数完成，到底归谁，由 [调用约定](../calling-conventions/) 决定
### 撤销栈空间分配
leave指令用于撤销空间等效于
```asm
mov rsp, rbp  ; 将 RSP 重置为 RBP 的位置，瞬间“丢弃”所有局部变量空间
pop rbp       ; 从栈中弹出之前保存的调用者的 RBP 值到 RBP 寄存器，RSP + 8
```
### 恢复执行流
执行ret:从栈顶(栈顶已在返回地址)弹出返回地址存入RIP寄存器同时RSP再增8字节
*数据未被清理，可能被读取，称之为Uninitialized Stack Variable Leak*

### 相关
- [调用约定](../calling-conventions/) — 参数怎么传、谁负责清栈、哪些寄存器要保存
- x86_64_CPU工作流 — rsp/rbp/rdi/rsi 等寄存器的用途
- 虚拟内存与物理内存 — 分页、MMU、页表
