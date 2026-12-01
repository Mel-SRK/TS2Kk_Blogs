---
title: 数据布局
description: 以 x86-64 Linux 为例，记录 C 类型大小与对齐规则、结构体填充、eightbyte 分类传参与 union/位域/字节序细节。
pubDate: '2026-10-19'
category: 技术
tags:
- Linux
- ABI
- C
cover: notebook
---

ABI 管两件事:函数边界上的数据怎么交接([调用约定](../calling-conventions/))，以及数据在内存里摆成什么样。后者就是这篇。
栈上的局部变量、堆上 malloc 出来的对象、全局变量，全都按同一套规则。算偏移、认结构体、读 chunk 头都靠它，而 sizeof 几乎永远不等于成员之和，无法手算。

## 类型大小与对齐
x86-64 Linux 实测:

| 类型 | 大小 | 对齐数 |
| --- | --- | --- |
| char | 1 | 1 |
| short | 2 | 2 |
| int | 4 | 4 |
| long / long long / 指针 | 8 | 8 |
| float | 4 | 4 |
| double | 8 | 8 |
| long double | 16 | 16 |

对齐数一般等于自身大小。三条摆放规则:
1. 每个成员放在「能整除自己对齐数」的偏移上，不够就在前面补 padding
2. 结构体整体大小向上取整到「最大成员对齐数」的倍数，末尾补 padding
3. 嵌套结构体先算完内层，内层整体再作为一个成员参与外层的对齐

## padding 实例
```c
struct Note { char name[16]; int id; char *content; int size; };
struct Bad  { char c; long l; int i; };
```
```sh
struct Note  sizeof=40   name=0  id=16  content=24  size=32
struct Bad   sizeof=24   c=0     l=8    i=16
```
Note 里 id 占 16 到 19，content 要求 8 对齐，所以 20 到 23 补 4 字节空位；size 在 32，末尾再补 4 字节凑到 40。
Bad 里 c 占 0，l 要求 8 对齐，1 到 7 补 7 字节；i 在 16，末尾补 4 字节到 24。
这两个差值就是 padding，IDA 里看到的是一个 40 字节的对象，不是一个 16+4+8+4 的东西。

## 按值传结构体:eightbyte 分类
这是 System V AMD64 ABI 里最绕的一块，也是「不超过 16 字节走寄存器」这句话的出处。
规则:把对象按 8 字节切成若干 eightbyte，每个 eightbyte 判定类别。全是整型/指针的算 INTEGER，含浮点的算 SSE，取不到地址或含未对齐成员的整个对象算 MEMORY。
- INTEGER 类用通用寄存器传，SSE 类用 xmm 传，一个对象可以同时用两类
- 寄存器不够了，或者出现 MEMORY 类，整个对象改成走栈传
- 返回值同理，只是目的地换成 rax/rdx 和 xmm0/xmm1

实测几个典型:

```asm
struct DD{double a,b;}     -> xmm0、xmm1                两个 eightbyte 都是 SSE
struct LD{long a;double b;} -> rdi、xmm0                一个 INTEGER 一个 SSE，各用各的
struct C4{char a,b,c,d;}   -> edi                      不足 8 字节，一个 eightbyte
struct{long a,b;}          -> rax:rdx 返回             16 字节，直接进两个寄存器
struct{long a,b,c;}        -> 隐式指针占 rdi，其余参数整体后移一位
```
结构体超过 16 字节，或者存在未对齐成员（如 packed 导致成员未按自身对齐要求放置）时，就被判成 MEMORY 类。这里参数和返回值走两条不同的路，最容易记混:

- **当返回值**:MEMORY 类才用隐式指针。主调函数在栈上留好空间，把这块空间的地址放在 rdi 传进去，于是原本的第 1 个真参数被挤到 rsi，往后依次错位。实测 `struct P{long a,b,c;} make(int a)`:一进门 `movq %rdi,-40(%rbp)` 存的是结果地址，`movl %esi,-44(%rbp)` 存的才是 a
- **当参数**:MEMORY 类不走隐式指针，主调函数直接把整个对象拷到栈上，通用寄存器照常留给后面的参数。实测 `long f_mem(struct P p, long x)`:p 的成员从 `16(%rbp)` 那片栈参数区读，x 反而稳稳在 rdi

也就是说「隐式指针占 rdi 并把参数挤后一位」是返回值的规则，套到参数上就错了。

## union、位域、packed、字节序
```sh
union Mix{char c;long l;double d;char s[20];}  sizeof=24
union Nest{struct{long l;int i;}s; double d; char buf[9];}  sizeof=16
struct Bits{unsigned a:1;b:3;c:12;d:20;}  sizeof=8
struct __attribute__((packed)) Pk{char c;long l;int i;}  sizeof=13  c=0 l=1 i=9
```
union 的大小是「最大成员的大小」向上取整到「最大成员对齐数」的倍数。Mix 里最大成员是 20 字节的数组，对齐数 8，所以是 24 而不是 20。Nest 里最大成员是 16 字节的结构体，所以 16。
位域按声明顺序往字节里塞，跨类型、跨编译器的行为不一定一致。Bits 里 1+3+12+20 共 36 位，超过 32 位所以要续到 8 字节。
packed 关掉所有 padding，Pk 从 24 变成 13，成员偏移 0、1、9。代价是成员可能落在不对齐的地址上，x86 上还能跑，取成员会慢，ARM 上直接崩。

字节序是 x86 的小端:多字节整数在内存里低位字节在前，所以 `0x41424344` 在内存里读出来是 `44 43 42 41`。这决定了 payload 里 p64 一个地址时八个字节怎么排，也决定了溢出到某个变量时会先覆盖它的哪几个字节。

## 注意
- 算偏移必须按实际布局。手加成员大小是最常见的错，尤其是「char 数组后面跟一个 int」这种组合
- 结构体作返回值且超过 16 字节时，隐式返回指针会占掉 rdi，第 1 个真参数顺延到 rsi（作参数时则直接拷到栈上，不影响 rdi）
- 栈上局部变量的排布也遵守这套，所以 `char buf[16]` 后面紧跟的可能是别的局部变量而不是 rbp，溢出多少字节到返回地址要按实际栈帧算，不能只看 buf 大小
- 堆题里的对象是 malloc 出来的结构体，偏移要对得上，chunk 头的 size 字段低位还兼作标志位

## 相关
- [调用约定](../calling-conventions/) — 函数边界上的寄存器与栈规则
- [栈](../linux-stack-frame/) — 栈帧布局、canary 与返回地址的位置
- [ELF文件结构](../elf-file-structure/) — 段、符号表、重定位
- 堆 — malloc 与分配器
