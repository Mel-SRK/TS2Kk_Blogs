---
title: ELF文件结构
description: 梳理 Linux ELF 文件头、节区与程序头表布局、静态/动态链接、PLT/GOT 延迟绑定及符号解析原理。
pubDate: '2026-01-01'
category: 技术
tags:
- Linux
- ELF
- ABI
cover: notebook
---

Linux下的可执行可链接文件，ELF文件是一系列代码、数据、表按照一定规则打包起来的数据包。在`/usr/include/elf.h`文件定义(包含了定义 ELF 头、程序头、节区头等关键结构的类型、宏和结构体，用于编写分析、链接、加载或运行 ELF 二进制文件的工具)
在Linux下主要有三种类型：
- 可重定位文件(Relocatable File),包含由编译器生成的代码及数据。链接器会将它与其他目标文件链接起来从而创建可执行文件或者共享目标文件。Linux中通常使用`.o`后缀
- 可执行文件(Executable File),就是通常在Linux中执行的文件
- 共享目标文件(Shared Object File),包含代码和数据，我们通常称之为库文件，一般以`.so`结尾(链接器ld,可能会处理他和其他可重定位文件以及共享目标文件，生成另外一个目标文件。动态链接器将它与可执行文件以及其他共享目标组合在一起生成进程镜像)
目标文件由汇编器和链接器创建，是文本程序的二进制形式，可以直接在处理器上运行。需要虚拟机运行的程序不在此范畴内(Java等)
## 可执行文件编译过程

1. 预处理阶段：主要将`#`开头的库源码导入，删除注释，添加行号和文件名标识  
    该步骤的命令为： `gcc -E test.c -o test.i`
2. 编译阶段: 将C语言代码进行分析，编译为汇编语言`assembly`  
    该步骤的命令为: `gcc -S test.i -o test.s`
3. 汇编阶段：将汇编语言转换为机械代码  
    该步骤的命令为: `gcc -c test.s -o test.o`
4. 链接阶段: 将可执行文件所依赖库进行链接，并生成可执行文件，分为`静态链接`和`动态链接`  
    该步骤的命令为: `gcc test.o -o test`  
    默认使用的是动态链接，若要使用静态链接则使用参数`-static`: `gcc test.o -o test -static`
## ELF结构布局
ELF结构布局：头部（ELF Header）、程序头表（Program Header Table）、节区（Sections）、节区头表（Section Header Table）等部分组成。
1. ELF Header：位于文件开头，包含整个文件的基本信息，如文件类型，目标机器架构，文件版本等。
2. Program Header Table：用于描述文件中各个段(Segments)在内存中的映射情况。OS加载ELF文件时依据此表中的信息将对应的段映射到内存中的指定位置
3. Sections：以不同的读写权限等将不同的段分为不同的节区
4. Section Header：各个节区的描述，提供了每个节区的名称，大小，偏移量等。用于对节区的访问和处理
5. 节（Section）是链接视图，位于磁盘上的目标文件/ELF 文件中（供链接器使用）；段（Segment）是执行视图，描述如何映射到内存中（供加载器/内核使用）。
6. 节可以自定义，但不能以`.`作为节名开头
> `_start`会在程序进入主函数之前进行准备工作，是程序真正的入口
## 加载原理
操作系统执行ELF文件时，首先读取ELF Header获取文件的基本信息，确认文件类型与架构等。然后依据Program Header Table将文件的各个段映射到内存中合适的位置(如：代码段映射到Text段或将数据映射到Data段)，最后程序便可以从ELF Header中指定的入口点开始执行

<img src="../../images/posts/elf-ctfwiki-layout.png" alt="ELF 文件链接视图与执行视图布局" width="740" height="820" loading="lazy" decoding="async">

## 文件结构知识点
目标文件既会参与链接也会参与程序执行，根据不同的过程，目标文件格式提供了两种视图

<img src="../../images/posts/elf-ctfwiki-object-format.png" alt="ELF 目标文件双视图格式对比" width="578" height="351" loading="lazy" decoding="async">

1. Header中的各个字段有不同的含义：e_type存放文件类型，e_machine存放目标机器架构，e_entry存放入口地址等。
2. 不同的节区有不同的特点及用途：.text存放可执行的机器指令，.data存放已初始化的全局变量及静态变量，.rodata节区存放只读数据等。
3. Program Header Table(PHT) 和 Section Header Table(SHT) 的结构和作用：**Section Header Table 是给链接器（Linker）看的，Program Header Table 是给加载器（Loader/Kernel）看的。** PHT描述了系统如何创建进程映像，告诉内存文件内各个部分应该映射到内存中的何位置以及应有的权限。而SHT描述了文件中的所有的Section信息，链接器会根据SHT将多个目标文件(.o)合并到相应的 Section。
### ELF Header
ELF Header描述了ELF文件的概要信息，数据结构如下:
```c
#define EI_NIDENT   16

typedef struct {
    unsigned char   e_ident[EI_NIDENT];
    ELF32_Half      e_type;
    ELF32_Half      e_machine;
    ELF32_Word      e_version;
    ELF32_Addr      e_entry;
    ELF32_Off       e_phoff;
    ELF32_Off       e_shoff;
    ELF32_Word      e_flags;
    ELF32_Half      e_ehsize;
    ELF32_Half      e_phentsize;
    ELF32_Half      e_phnum;
    ELF32_Half      e_shentsize;
    ELF32_Half      e_shnum;
    ELF32_Half      e_shstrndx;
} Elf32_Ehdr;
/*
e_ident ： ELF 的一些标识信息(魔术字符)，前四位为.ELF, 其他的信息比如大小端等
e_machine ： 文件的目标体系架构，比如 ARM
e_version : 0 为非法版本，1 为当前版本
e_entry ： 程序入口的虚拟地址
e_phoff ： 程序头部表偏移地址
e_shoff ： 节区头部表偏移地址
e_flags ：保存与文件相关的，特定于处理器的标志
e_ehsize ：ELF 头的大小
e_phentsize ： 每个程序头部表的大小
e_phnum ：程序头部表的数量
e_shentsize：每个节区头部表的大小
e_shnum ： 节区头部表的数量
e_shstrndx：节区字符串表位置
*/
```
**S**ection **H**eader:
```c
typedef struct {
    Elf32_Word sh_name;      // 节名称在字符表中的偏移
    Elf32_Word sh_type;      // 节类型 (如 SHT_PROGBITS)
    Elf32_Word sh_flags;     // 节标志 (如 SHF_ALLOC, SHF_EXECINSTR)
    Elf32_Addr sh_addr;      // 该节在内存中的虚拟起始地址 (Virtual Address)
    Elf32_Off  sh_offset;    // 该节在文件中的偏移
    Elf32_Word sh_size;      // 节的大小（字节数）
    ...
} Elf32_Shdr;
```
sh_name存储的是对应字符在`strtab`中的偏移，`strtab`不会存储所有的字符串，会利用偏移+`\0`进行截断使用子串进行优化。

每个成员都是e开头的(elf的缩写)
#### e_ident
ELF提供了一个目标文件框架，用于处理支持多种处理器与多种编码格式的机器。变量给出了用于解释文件中与机器无关的数据的成分，数组中不同下标的方式:

| 宏名称        | 下标  | 目的      |
| ---------- | --- | ------- |
| EI_MAG0    | 0   | 文件标识    |
| EI_MAG1    | 1   | 文件标识    |
| EI_MAG2    | 2   | 文件标识    |
| EI_MAG3    | 3   | 文件标识    |
| EI_CLASS   | 4   | 文件类     |
| EI_DATA    | 5   | 数据编码    |
| EI_VERSION | 6   | 文件版本    |
| EI_PAD     | 7   | 补齐字节开始处 |

## 链接知识点
### 工具
gcc编译参数：
- `-c`: 将`a.c`编译为`a.o`文件不进行链接
- `-fno-stack-protector`: 禁用栈保护。默认会开启栈保护(GCC默认会增加一些代码来检测栈溢出)，删除就会让编译的程序更小方便我们分析
- `-m32`: 将`a.c`编译为32可执行文件
ld参数:
- `ld`: 该命令用于将`.o`文件链接为库文件或者可执行文件
- `-m elf_i386`: 指定链接输入的格式为 `32` 位 x86 结构的 ELF 可执行文件
- `-e main`: 指定程序的入口为`main`，一般C语言的默认就是main

1. 多个目标文件(ELF文件)需要组合成一个可执行文件或共享库时需要进行链接操作，分为静态链接和动态链接
2. 链接过程中符号表(Symbol Table,通常在.symtab节)用于记录程序中所有函数和全局变量的定义与引用信息，实现正确链接。
### 程序链接原理
#### 静态链接
静态指的是链接关系在最终生成的文件中就是确定并处理后的。静态链接中会把程序所调用的函数直接合并进程序的.text/.data/.bss并且在程序中对指令进行硬编码(直接替换为地址，也就是链接器进行的patch)
在符号表中保存了名字<=>对象的信息(跨目标文件引用的符号)，在多目标文件进行连接时候链接器便会进行静态链接
静态libc中会将被调用的符号全部打包进ELF文件中
在开启了PIE的静态链接文件中程序会自己实现随机化的偏移而不依赖动态链接器。
#### 动态链接
不直接把调用的函数链接进文件，而是通过保存相关动态符号、重定位信息和共享库依赖的方式保证可以通过动态链接在程序初始化或者程序执行的过程中解析变量或者函数引用来实现外部函数的调用。ELF文件中某些节区以及头部元素与动态链接有关。
#### PLT/GOT与延迟绑定
初次调用:

<img src="../../images/posts/elf-plt-got-first-call.png" alt="PLT/GOT 延迟绑定初次调用流程" width="1082" height="699" loading="lazy" decoding="async">

再次调用:

<img src="../../images/posts/elf-plt-got-second-call.png" alt="PLT/GOT 延迟绑定再次调用流程" width="1072" height="699" loading="lazy" decoding="async">

##### Dynamic Linker
> 在Linux ELF中，程序解释器是文件中声明的一个角色而动态链接器(常见ld.so)是通常承担这个角色的具体程序。

动态链接器构造程序的时候，链接编辑器会在可执行文件的程序头添加一个`PT_INTERP`元素类型的元素用于告诉系统将动态链接器作为程序的解释器来调用.
可执行程序和动态链接器配合创建进程镜像：
1. 将可执行文件的内存段添加到进程镜像中
2. 将共享目标文件的内存段添加到进程镜像中
3. 为可执行文件以及共享目标文件进行重定位
4. 如果传递给动态链接器一个文件描述符的话就将其关闭
5. 将控制权传递给进程，这会给人一种从可执行文件处拿到执行权的感觉
链接编辑器同样创建了各种各样的数据来协助动态链接器处理可执行文件和共享目标文件
- 类型为 SHT_DYNAMIC 的节. dynamic 包含了各种各样的数据，在这个节的开始处包含了其它动态链接的信息。
- 类型为 SHT_HASH 的节. hash 包含了符号哈希表。
- 类型为 SHT_PROGBITS 的节. got 以及. plt 包含了两个独立的表：全局偏移表，过程链接表。程序会利用过程链接表来处理地址独立代码。
因为所有的UNIX System V都会从一个共享目标文件中导入基本的系统服务，动态链接器会参与到每一个`TIS ELF-conforming`的程序的执行过程中
共享目标文件中可能会占用到与程序头地址不一致的虚拟地址空间，动态链接器会在程序拿到控制权时对程序进行重定位，环境变量`LD_BIND_NOW`会指定这一行为。要么`LD_BIND_NOW`不存在当前进程环境中或者为值空进行延迟绑定，要么存在且具有一个非空的值则进行立即绑定。动态链接器可以延迟解析过程链接表的入口，这其实就是plt表的延迟绑定。
##### Function Address
可执行文件中的函数地址引用和共享目标文件中与其相关的引用可能不会被解析为一个值。共享目标文件(lib)中对应引用将会被动态解析器解析到函数本身对应的虚拟地址处。可执行文件中对应的引用将会被链接器编辑器解析为过程中对应函数的项中的地址。
为了允许不同的函数地址可以按照预期工作，如果一个可执行文件引用了一个定义在共享目标文件中的函数，那么链接编辑器就会把相应函数的过程链接表项放到与他关联的符号表表项中。动态链接器会对这种符号表项进行特殊处理。若动态链接器在寻找一个符号且遇到了一个符号表象在可执行文件中的符号，那么他会:
- 如果符号表项的`st_shndx` 不是`SHN_UNDEF` ，动态链接器就会找到这个符号的定义，并且使用它的 st_value 来作为符号的地址。
- 如果`st_shndx` 是`SHN_UNDEF` 并且符号的类型是`STT_FUNC` ，而且`st_value` 成员不是 0，动态链接器就会把这个表项视为特殊的，并且使用`st_value` 的值作为符号的地址。
- 否则，动态链接器就会认为在可执行文件中的符号是未定义的，然后继续处理。
一些重定位与过程链接表有关。这些表项用于直接函数调用而不是引用函数地址。**这些重定位不会按照上面的方式处理**,因为动态链接器必须不能重新定向过程链接表并使其指向他们本身。
##### Shared Object Dependencies
当链接器在处理一个归档库(静态库)的时候会提取出库成员并拷贝到输出目标文件中，因此在执行的过程中不需要动态链接器的参与。共享目标文件则必需要合适的目标文件attach到进程镜像中可执行文件和共享目标文件会专门描述他们的依赖关系。
DT_NEEDED会在动态链接器为目标文件创建内存段的时候描述了需要依赖什么文件来支持程序的服务。通过不断的连接被引用的共享目标文件(无论一个共享目标文件被引用了多少次也只会被动态链接器链接一次)以及依赖来建立一个完整的进程镜像。解析符号引用时，动态链接器会使用BFS(广度优先搜索)来查找符号表。也就是说，他会优先检查文件本身的符号表，然后才会按照顺序检查DT_NEEDED入口的符号表，再进一步检查依赖的符号表以此类推。共享目标文件必须可以被程序读取，其他权限则非必要。
依赖列表中的名字要不是DT_SONAME中的字符串，要么就是用于构建对应目标文件的共享目标文件路径。(例如：一个链接器使用了带有DT_SONAME项名字叫做lib1的共享目标文件以及一个其他路径为/usr/lib/lib2的共享库目标文件，那么可执行文件中便会含有lib1和/usr/lib/lib2的依赖列表)
若一个共享目标文件包含`/`，动态链接器便会直接使用此字符串作为路径名，若名字中没有`/`则由三种机制来决定共享目标文件的搜索顺序:
- 首先动态数组标记可能会给出一个包含一系列以`:`分割的目录的字符串(path1:path2:...:)来先后搜索各个path
- 其次进程环境变量中的`LD_LIBRARY_PATH`包含了一系列上述形式的路径(最后可能会有一个`;`),后面跟有另外一个目录列表(后面跟着的目录列表后面也可能跟着目录列表),例如：
	- LD_LIBRARY_PATH=/home/.../lib:/home/.../lib:
	- LD_LIBRARY_PATH=/home/.../lib;/home/.../lib:
	- LD_LIBRARY_PATH=/home/.../lib:/home/.../lib:;
	所有的LD_LIBRARY_PATH中的目录只会在搜索完DT_RPATH后才会进行搜索。尽管有一些程序(如链接编辑器)在处理`;`前后的列表方式不同但是动态链接器的**处理方式完全一样**，除此之外，动态链接器接受分号表示语法，正如上面所描述的样子。
- 最后如果前面所有的方式都没能奏效，则动态链接器会对`/usr/lib`下进行搜索
注意：
> **为了安全性，对于`set-user` 以及 `set-group` 标识的程序，动态链接器忽略搜索环境变量（例如`LD_LIBRARY_PATH`），仅仅搜索`DT_RPATH`指定的目录和`/usr/lib`。**
### Symbol Resolution
#### 基本原理
链接器在处理目标文件的时候需要对目标文件中的某些位置进行重定位确保程序可以正常执行(当程序调用了一个函数的时候，相关的调用指令必须把程序流跳转到合适的地址)
在elf文件中，所有需要重新定位的节通常都有对应的重定位表(例如.text节的重定位表通常为.rel.text)
例如一个程序导入某个函数的时候，.dynstr会包含对应函数名的字符串，.dynsym中就会包含一个具有相应名称的符号(ELF_Sym),在.rel.plt中就会包含一个指向这个符号的重定位表项，其对应关系为:

<img src="../../images/posts/elf-rel-plt-dynsym.png" alt=".rel.plt 与 .dynsym/.dynstr 对应关系" width="1476" height="1028" loading="lazy" decoding="async">

##### link_map
link map是程序启动中在堆上或者私有内存中创建的一个C语言双向链表结构体，用于记录当前进程中加载的所有共享库模块信息(保存当前 ELF 对象的动态链接信息/各表基址)
#### 具体操作
##### `_dl_runtime_resolve`
在32位和64位中有不同的_dl_runtime_resolve函数，32位版本代码为:
```c
        .text
        .globl _dl_runtime_resolve
        .type _dl_runtime_resolve, @function
        cfi_startproc
        .align 16
_dl_runtime_resolve:
        cfi_adjust_cfa_offset (8)
        _CET_ENDBR
        pushl %eax                # Preserve registers otherwise clobbered.
        cfi_adjust_cfa_offset (4)
        pushl %ecx
        cfi_adjust_cfa_offset (4)
        pushl %edx
        cfi_adjust_cfa_offset (4)
        movl 16(%esp), %edx        # Copy args pushed by PLT in register.  Note
        movl 12(%esp), %eax        # that `fixup' takes its parameters in regs.
        call _dl_fixup                # Call resolver.
        popl %edx                # Get register content back.
        cfi_adjust_cfa_offset (-4)
        movl (%esp), %ecx
        movl %eax, (%esp)        # Store the function address.
        movl 4(%esp), %eax
        ret $12                        # Jump to function address.
        cfi_endproc
        .size _dl_runtime_resolve, .-_dl_runtime_resolve
```
`_dl_runtime_resolve`中执行的最核心的函数就是`_dl_fixup`
---
## 内存映射知识点
1. ELF文件中的段在内存中的映射遵循PHT中定义的规则。
2. 通过虚拟内存管理机制实现对 ELF 文件段的准确映射和执行。
## 其他
file:文件基本信息
readelf:工具可查看elf文件结构。
nm:分析ELF文件的符号表
objdump:
- `-s`: 使用16进制显示每个节的数据
- `-d`: 查看`disassemble`反汇编后的汇编代码
- `-h`: 查看节的头信息
- `-x`: 显示完整的头信息
- `-j`: 指定需要查看的节
### 常见的节

| 名称                 | 类型               | 属性                        | 含义                                                                                                                                     |
| ------------------ | ---------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| .bss               | SHT_NOBITS       | SHF_ALLOC + SHF_WRITE     | 包含将出现在程序的内存映像中的未初始化数据。根据定义，当程序开始执行，系统将把这些数据初始化为 0。此节区不占用文件空间。                                                                          |
| .comment           | SHT_PROGBITS     | (无)                       | 包含版本控制信息。                                                                                                                              |
| .data              | SHT_PROGBITS     | SHF_ALLOC + SHF_WRITE     | 这些节区包含初始化了的数据，将出现在程序的内存映像中。                                                                                                            |
| .data1             | SHT_PROGBITS     | SHF_ALLOC + SHF_WRITE     | 这些节区包含初始化了的数据，将出现在程序的内存映像中。                                                                                                            |
| .debug             | SHT_PROGBITS     | (无)                       | 此节区包含用于符号调试的信息。                                                                                                                        |
| .dynamic           | SHT_DYNAMIC      |                           | 此节区包含动态链接信息。节区的属性将包含 SHF_ALLOC 位。SHF_WRITE 位是否被设置取决于处理器。                                                                               |
| .dynstr            | SHT_STRTAB       | SHF_ALLOC                 | 此节区包含用于动态链接的字符串，大多数情况下这些字符串代表了与符号表项相关的名称。                                                                                              |
| .dynsym            | SHT_DYNSYM       | SHF_ALLOC                 | 此节区包含了动态链接符号表。                                                                                                                         |
| .fini              | SHT_PROGBITS     | SHF_ALLOC + SHF_EXECINSTR | 此节区包含了可执行的指令，是进程终止代码的一部分。程序正常退出时，系统将安排执行这里的代码。                                                                                         |
| .got               | SHT_PROGBITS     | SHF_ALLOC + SHF_WRITE     | 此节区包含全局偏移表。                                                                                                                            |
| .hash              | SHT_HASH         | SHF_ALLOC                 | 此节区包含了一个符号哈希表。                                                                                                                         |
| .init              | SHT_PROGBITS     | SHF_ALLOC + SHF_EXECINSTR | 此节区包含了可执行指令，是进程初始化代码的一部分。当程序开始执行时，系统要在开始调用主程序入口之前（通常指 C 语言的 main 函数）执行这些代码。                                                            |
| .interp            | SHT_PROGBITS     |                           | 此节区包含程序解释器的路径名。如果程序包含一个可加载的段，段中包含此节区，那么节区的属性将包含 SHF_ALLOC 位，否则该位为 0。                                                                   |
| .line              | SHT_PROGBITS     | (无)                       | 此节区包含符号调试的行号信息，其中描述了源程序与机器指令之间的对应关系。其内容是未定义的。                                                                                          |
| .note              | SHT_NOTE         | (无)                       | 此节区中包含注释信息，有独立的格式。                                                                                                                     |
| .plt               | SHT_PROGBITS     |                           | 此节区包含过程链接表（procedure linkage table）。                                                                                                   |
| .relname .relaname | SHT_REL SHT_RELA |                           | 这些节区中包含了重定位信息。如果文件中包含可加载的段，段中有重定位内容，节区的属性将包含 SHF_ALLOC 位，否则该位置 0。传统上 name 根据重定位所适用的节区给定。例如 .text 节区的重定位节区名字将是：.rel.text 或者 .rela.text。 |
| .rodata .rodata1   | SHT_PROGBITS     | SHF_ALLOC                 | 这些节区包含只读数据，这些数据通常参与进程映像的不可写段。                                                                                                          |
| .shstrtab          | SHT_STRTAB       |                           | 此节区包含节区名称。                                                                                                                             |
| .strtab            | SHT_STRTAB       |                           | 此节区包含字符串，通常是代表与符号表项相关的名称。如果文件拥有一个可加载的段，段中包含符号串表，节区的属性将包含 SHF_ALLOC 位，否则该位为 0。                                                          |
| .symtab            | SHT_SYMTAB       |                           | 此节区包含一个符号表。如果文件中包含一个可加载的段，并且该段中包含符号表，那么节区的属性中包含 SHF_ALLOC 位，否则该位置为 0。                                                                  |
| .text              | SHT_PROGBITS     | SHF_ALLOC + SHF_EXECINSTR | 此节区包含程序的可执行指令。                                                                                                                         |
传统非 CET 二进制的 PLT 表项是 16 字节对齐的，并且可以偏移 6 个字节（进入慢路径解析）还能正常运行（开启 Intel IBT/CET 使用 `.plt.sec` 时不适用）

<img src="../../images/posts/elf-ctfwiki-walkthrough.png" alt="ELF 文件完整结构总览图" width="6672" height="4725" loading="lazy" decoding="async">
