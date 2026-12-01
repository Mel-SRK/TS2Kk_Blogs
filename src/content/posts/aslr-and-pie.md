---
title: ASLR与PIE
description: 拆解 Linux 进程虚拟地址空间分段、ASLR 与 PIE 的协同机制、32/64 位随机化范围与内核档位配置。
pubDate: '2026-10-01'
category: 技术
tags:
- Linux
- 保护机制
- ASLR
- PIE
cover: desk
---

## 虚拟地址空间与随机化

ASLR（地址空间随机化）是操作系统的一种随机化保护由内核，动态链接器和程序自身共同完成。其对内存布局中堆栈，共享库等线性区布局进行随机化加大攻击者访问目标内存的难度：
- 在ASLR的实现中，系统会将一个Linux进程的用户虚拟地址空间分为`ELF 主程序,heap/brk,mmap,VDSO/VSYSCALL等特殊映射，stack`
	```c
	一个 Linux 进程的用户虚拟地址空间
	│
	├── ELF 主程序
	│   ├── .text
	│   ├── .rodata
	│   ├── .data
	│   └── .bss
	│
	├── heap / brk
	│
	├── mmap 区域
	│   ├── libc.so
	│   ├── ld-linux.so
	│   ├── 其他 .so
	│   ├── 匿名 mmap
	│   └── 共享内存等
	│
	├── VDSO / VSYSCALL 等特殊映射
	│
	└── stack
	```
	然后随机化:
	```c
	ASLR
	│
	├── PIE 主程序 → 随机化 ELF load bias
	├── mmap 区域  → 随机化 mmap base
	├── heap       → 随机化 brk
	├── stack      → 随机化 stack top
	└── VDSO 等    → 也可以随机化
	```
- 对于现代计算机这个范围很小，在32位的x86 Linux中，虚拟地址宽度为32bit。对于4KB的页来说虚拟地址的低12bit用作页内偏因此随机化无法改变低12bit。同时用户态的虚拟地址空间本身受到内核地址空间布局和页表映射(Page Directory Index,Page Table Index各10bit)等限制，所以实际可用于ASLR的随机范围远小于理论上的20bit。但在64位系统中有大的多的虚拟地址空间因此可以提供显著更大的随机范围。
由于ASLR是由操作系统层面实现的技术，而二进制文件本身并不支持随机化，因此出现了ASLR的绕过方式(ret2plt,GOT劫持，地址爆破等)，PIE可以完善随机化
PIE(位置无关可执行文件)在应用层的编译器上实现，通过将程序编译为位置无关代码(PIC)让程序可以被加载到任意位置类似一个共享库。在PIE与ASLR同时开启的情况下攻击难度将大大提升，现代操作系统基本默认开启，老旧操作系统可能因为性能问题只有部分开启。
## ASLR 与 PIE 的组合行为

若只开启ASLR则非PIE程序不参与随机，但动态库，共享库等正常随机
若只开启PIE系统不会有随机行为所以地址完全固定，与全关效果类似且性能更差
二者都开时所有base地址都会正常随机分配
在`/proc/sys/kernel/randomize_va_space`下包含ASLR的档位设置(0/1/2)：档位1会随机mmap/stack/vdso（以及PIE主程序），档位2会添加heap/brk

| 区域 / 对象            | 通常是否随机         | 典型地址          |
| ------------------ | -------------- | ------------- |
| **主程序（PIE）**       | PIE + ASLR 时随机 | `0x55...`     |
| **libc**           | ASLR 时随机       | `0x7f...`     |
| **动态链接器 ld-linux** | ASLR 时随机       | `0x7f...`     |
| **其他共享库 `.so`**    | ASLR 时随机       | `0x7f...`     |
| **heap**           | ASLR 时随机       | 常见 `0x55...`  |
| **stack**          | ASLR 时随机       | `0x7fff...`   |
| **mmap 区域**        | ASLR 时随机       | 常见 `0x7f...`  |
| **VDSO**           | 随机             | `0x7f...` 一带  |
| **VSYSCALL**       | 特殊，通常固定        | 老的固定地址        |
| **主程序（非 PIE）**     | 通常固定           | `0x400000` 一带 |
