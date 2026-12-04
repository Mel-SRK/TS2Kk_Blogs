---
title: 调用约定
description: 详解 System V AMD64 ABI、x86-32/Win32 常见调用约定、Itanium C++ 名字修饰与 Linux syscall 传参约定。
pubDate: '2026-09-09'
category: 技术
tags:
- Linux
- ABI
- 汇编
- C
cover: notebook
---

## API与ABI
### API
*Application Programming Interface*,应用程序编程接口规定了程序/库提供了哪些功能以及如何调用。API主要服务于开发者(常见的函数调用便是API)
### ABI
*Application Binary Interface*,应用程序二进制接口规定了编译出来的二进制文件如何进行交互。例如:编译器解决的参数压栈顺序，返回值存到哪里，谁负责清栈等等问题时与链接器，运行库共同遵守一套约定便是ABI,被编译出来的程序在运行时也必须遵守这些约定与其他二进制程序交互。
调用约定是ABI的一部分
## 调用约定
当函数导出被调用时，其需要遵守主要的调用约定以便于使用，多语言混合项目中，若错误的使用了不同的约定会导致严重的问题(比如堆栈破坏)。以Delphi调用C函数为例:Delphi 的缺省约定是 Borland 的 register(前三个参数走 eax/edx/ecx)，C 语言缺省是 cdecl，两边对不上，所以一般把 C 函数显式声明成 stdcall，如:`int __stdcall add(int a,int b);`
- 不同的编译器产生栈帧的方式不尽相同，主调函数不一定可以完成清理但是被调函数一定可以完成(未产生错误的情况下)，所以跨平台开发中stdcall较多被使用。

### AMD64(System V AMD64 ABI)调用约定
Linux 64 位程序走的是 System V AMD64 ABI，跟下面那堆 32 位 Windows 约定是两套东西:参数主要靠寄存器传，栈只有在寄存器不够用的时候用于传参。
- 整型与指针参数按顺序进 rdi、rsi、rdx、rcx、r8、r9，第 7 个起从右往左压栈，第 7 个落在 rbp+16
- 浮点参数单独计数，进 xmm0 到 xmm7，与整型参数互不占名额。`mx(int, double, long, float, int, double, long, long)` 实际是 edi、xmm0、rsi、xmm1、edx、xmm2、rcx、r8
- 返回值:整型与指针在 rax，`__int128` 在 rdx:rax(rdx 存高 64 位)，float/double 在 xmm0(第二个在 xmm1)，long double 仍在 x87 的 st0；结构体不超过 16 字节且能装进寄存器时直接放 rax:rdx 或 xmm0:xmm1，**返回值**超过 16 字节才改由主调函数传隐式指针，该指针占 rdi，后面的参数整体后移一位(作参数的大结构体不走这条路，直接拷到栈上，见 [数据布局](../data-layout/))
- caller-saved(易失):rax、rcx、rdx、rsi、rdi、r8 到 r11、xmm0 到 xmm15。被调函数可以随便改，主调函数要留就得自己先存
- callee-saved(非易失):rbx、rbp、r12 到 r15。被调函数用过必须原样还回来，所以覆盖栈上保存的 rbp/rbx 可以顺带控制它们
- 栈对齐:函数入口处 rsp+8 必须是 16 的倍数，等价于 call 执行前 rsp 16 字节对齐。不满足时函数里的 movaps/movdqa 直接 SIGSEGV，ROP 链逻辑全对却一进函数就崩，多半是这条
- red zone:rsp 以下 128 字节归叶函数，可以写而不调整 rsp。不开栈保护时 `-O2` 编出来的 `char buf[64]` 常落在 -72(%rsp)，一个 sub 都不做；信号处理会踩掉它，所以内核态禁用
- 变参函数:调用前 al 要放用到的向量寄存器个数，printf 系靠它决定要不要保存 xmm
- 方向标志 DF 必须为 0，否则字符串指令反向走
- 与 syscall 的区别:系统调用号在 rax，参数是 rdi、rsi、rdx、r10、r8、r9。第 4 个是 r10 不是 rcx，因为 syscall 指令拿 rcx 存返回地址、拿 r11 存 rflags

### x86-32 与 Windows 的常见调用约定
#### cdecl调用约定
又称C调用约定，是C/C++编译器默认的函数调用约定。所有非C++成员(thiscall)和未使用stdcall或fastcall声明的函数默认都是cdecl调用。函数参数从右到左依次入栈，函数调用者负责清除栈中的参数，返回值在eax中。由于每次函数调用都需要清理栈中参数，所以cdecl会导致编译完的程序比使用stdcall的程序大(后者仅需在被调函数内生成一段清理代码即可`ret x`)，但stdcall共用清理代码的代价便是不支持可变参数函数的调用，且调用时实参和形参数目必须一致，否则会导致堆栈错误。（C函数中，cdecl方式的名字修饰约定是在函数名前加一个`_`;对于C++函数，除非使用extern "C",否则与C命名修饰方式不同）

- _可变参数函数支持条件:由右向左进栈并且由主调函数负责清除(参数出栈。可变参数函数可根据栈顶参数判断后续参数类型与数量)_
#### stdcall调用约定
微软 Win32 API 的标准调用方式，stdcall 名字里的 standard 指的就是这个(Win16 时代 API 用的是 PASCAL 约定，Win32 换成了 stdcall)。stdcall调用约定主调函数从右向左压栈，除指针或引用类参数外所有参数都采用传值方式传递，被调函数负责清除栈中参数，返回值在eax中。stdcall调用仅适用于参数个数固定的函数且调用时实参与形参数目不符会导致堆栈错误(栈不平衡)。对于C函数，stdcall的名称修饰方式是在函数名前添加下划线，在函数名后添加`@`加上函数参数大小(_`_functionname@number`_)
#### fastcall调用约定
fastcall调用约定是stdcall调用约定的变形，通常使用ecx与edx进行前两个DWORD(Double Word,在C中通常便是`unsigned long`类型)类型或更少字节的函数参数的传递，其余参数按照由右向左的顺序入栈，被调函数在返回前负责清除栈参数，返回值在eax中。因为前两个参数无需压栈等所以此调用约定通常更快于stdcall与cdecl。名称修饰方式为两个`@`后面跟函数参数列表大小(十进制,字节数)。
- **fastcall在不同编译器中可能有不同实现且在使用内嵌汇编代码时需要注意寄存器使用冲突问题。**
#### thiscall调用约定
C++类中的非静态函数必须接受一个指向主调对象的类指针(this指针)，并可能频繁使用该指针。调用非静态函数成员时，调用者必须提供调用对象地址，并将其作为隐藏的`this`参数传递给被调函数。(MSVC)编译器默认使用thiscall调用约定以提高传递存储C++类的非静态成员函数的this指针传参。**但在GCC32与x86_64中他们都有各自的ABI**
thiscall调用约定函数参数从右向左入栈。在MSVS中参数数目固定时，则类实例的this指针通过ecx寄存器传递给被调函数，被调函数自己清理堆栈。参数数目不定时，this指针最后入栈，主调函数清理堆栈。(thiscall通常只可由编译器使用/实现)
- **该调用约定特点随编译器变化，g++与cdecl中可以将非静态函数成员的`this`理解为一个隐式的第一个参数，且按照普通调用约定传递，主调函数在调用返回后负责清理。而在VC中，this指针存放在ecx寄存器中，参数由右向左压栈，被调函数负责清理**
#### naked call调用约定
naked call调用约定中编译器不产生保存(prologue)和恢复(epilogue)寄存器的代码，且不能用return返回返回值(只能用内嵌汇编返回结果)。该约定用于一些特殊场合，例如:声明处于非C/C++上下文中的函数，且由程序员自行编写初始化和清栈的内嵌汇编指令。
- *naked call非类型修饰符，所以此约定必须与`__declspec`同时使用(`__declspec(naked)`,`__declspec`是微软关键字)*
#### pascal调用约定
Pascal语言调用约定，参数按着从左至右的顺序入栈。Pascal语言不支持可变参数函数，因此参数类型与数量完全可知，堆栈的清理由被调函数负责，名称修饰方式无任何修改且全大写。Win3.X(16位)时支持真正的pascal调用约定;Win9.X(32位)以后被替换为stdcall(以C约定压栈以Pascal约定清栈)。
- Windows下可直接在函数声明前添加关键字__stdcall、__cdecl或__fastcall等标识确定函数的调用方式，如int __stdcall func()。Linux下可借用函数attribute 机制，如int __attribute__((__stdcall__)) func()。

|                                                                                                                                                                                           |                    |           |                        |                   |                |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------- | --------- | ---------------------- | ----------------- | -------------- |
| **调用方式**                                                                                                                                                                                  | **stdcall(Win32)** | **cdecl** | **fastcall**           | **thiscall(C++)** | **naked call** |
| **参数压栈顺序**                                                                                                                                                                                | 从右至左               | 从右至左      | 从右至左，Arg1在ecx，Arg2在edx | 从右至左，this指针在ecx   | 自定义            |
| **参数位置**                                                                                                                                                                                  | 栈                  | 栈         | 栈 + 寄存器                | 栈，寄存器ecx          | 自定义            |
| **负责清栈的函数**                                                                                                                                                                               | 被调函数               | 主调函数      | 被调函数                   | 被调函数              | 自定义            |
| **支持可变参数**                                                                                                                                                                                | 否                  | 是         | 否                      | 否                 | 自定义            |
| **函数名字格式**                                                                                                                                                                                | _name@number       | _name     | @name@number           |                   | 自定义            |
| **参数表开始标识**                                                                                                                                                                               | "@@YG"             | "@@YA"    | "@@YI"                 |                   | 自定义            |
| 注：C++因支撑函数重载、命名空间和成员函数等语法特征，采用更为复杂的名字修饰策略。<br><br>C++函数修饰名以"?"开始，后面紧跟函数名、参数表开始标识和按照类型代号拼出的返回值参数表。<br><br>例如，函数int Function(char *var1,unsigned long)对应的stdcall修饰名为"?Function@@YGHPADK@Z"。 |                    |           |                        |                   |                |

被调函数CalleeFunc分别声明为cdecl、stdcall和fastcall约定时，其汇编代码比较如下表所示：

|            |                                                                                                                                               |                                                                                                                                                                                                                      |                                                                                                                                                                                                                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|            | **cdecl**                                                                                                                                     | **stdcall**                                                                                                                                                                                                          | **fastcall**                                                                                                                                                                                                                                                                                                      |
| **主调函数职责** | sub   $0xc,%esp<br><br>movl  $0x33,0x8(%esp)<br><br>movl  $0x22,0x4(%esp)<br><br>movl  $0x11,(%esp)<br><br>call   8048354 &lt;CalleeFunc&gt;<br><br>add   $0xc,%esp | sub   $0xc,%esp<br><br>movl  $0x33,0x8(%esp)<br><br>movl  $0x22,0x4(%esp)<br><br>movl  $0x11,(%esp)<br><br>call   8048354 &lt;CalleeFunc&gt; | sub   $0x4,%esp<br><br>movl  $0x33,(%esp)<br><br>mov   $0x22,%edx<br><br>mov   $0x11,%ecx<br><br>call   8048354 &lt;CalleeFunc&gt; |
| **被调函数职责** | push %ebp<br><br>mov  %esp,%ebp<br><br>mov  0xc(%ebp),%eax<br><br>add  0x8(%ebp),%eax<br><br>add  0x10(%ebp),%eax<br><br>pop  %ebp<br><br>ret | push  %ebp<br><br>mov  %esp,%ebp<br><br>mov  0xc(%ebp),%eax<br><br>add   0x8(%ebp),%eax<br><br>add   0x10(%ebp),%eax<br><br>pop   %ebp<br><br>ret    $0xc <br><br>//执行ret指令并清理参数占用的堆栈(栈顶指针上移参数个数`*4=12`个字节，以释放压栈的参数) | push  %ebp<br><br>mov  %esp,%ebp<br><br>sub   $0x8,%esp<br><br>mov  %ecx,0xfffffffc(%ebp)<br><br>mov  %edx,0xfffffff8(%ebp)<br><br>mov  0xfffffff8(%ebp),%eax<br><br>add   0xfffffffc(%ebp),%eax<br><br>add   0x8(%ebp),%eax<br><br>leave<br><br>ret    $0x4<br><br>//ret <压栈参数字节数>。若参数不超过两个，则ret指令不带立即数，因为无参数被压栈 |

### x86-32函数参数的传递方式
x86 System V ABI中规定所有参数都通过堆栈完成(AMD64 下大部分参数走寄存器，见上文)。压栈顺序为从右到左。向被调函数传递的参数最后组成一个数组。因为压栈顺序且下标与函数参与声明顺序一致所以可通过数组的方式访问任意参数。
32位处理器中整型与指针大小相同(均为4字节)，浮点参数的传递与整型类似但在参数大小上有区别，x86中浮点型占8字节所以浮点参数同理，x86处理器中栈宽是4字节(64位为8字节)结构体和联合体的参数传递类似于上述方式但是占用空间会随结构体/联合体的不同而变化同时会对栈宽进行对齐。
#### x86-32函数返回值传递方式
下面的规则是 i386 的，64 位程序只在小尺寸整型和指针那一条上与它相同，其余全部不同，见后一节。
函数返回值可通过寄存器传递。当被调函数需要返回结果给调用函数时:
1. 若返回值不超过4字节通常将其保存在eax中返回
2. 若大于4字节小于8字节则通过eax+edx寄存器联合返回，其中edx保存高四字节，eax保存低四字节
3. 若返回值为浮点类型则通过专用协处理器浮点寄存器栈的栈顶返回(八个专用浮点寄存器组成的栈`ST(0)~ST(7)`)
4. 若返回值为结构体或联合体则主调函数向被调函数传递一个额外参数指向要保存返回值的地址(例如:`foo(p1,p2)`被转化为`foo(&p0,p1,p2)`)以引用形参数形式传回返回值(主调函数申请内存提供给被调函数将待返回数据拷贝到隐藏参数所指向的内存地址并把该地址作为隐参`&p0`传入eax寄存器)
5. 返回指向被调函数栈空间的地址会导致访问不确定的数据。
### AMD64下的返回值
结论在上面的 AMD64 调用约定里已经列过，这里给汇编对照，省得记混。
- 整型、指针、long long 一律装 rax 返回，eax+edx 拼接那套在 64 位下用不上
- `__int128` 走 rdx:rax，rdx 存高 64 位
- float 和 double 在 xmm0 返回(第二个值在 xmm1)，ST(0) 只剩 long double 还在用
- 结构体按大小分档，不超过 16 字节且能装进寄存器就直接从 rax:rdx 或 xmm0:xmm1 返回，超过 16 字节才退回隐式指针，而且该指针占 rdi，把后面的参数整体挤后一位

编译验证的两例:

```c
double fd(double a, float b){ return a + b; }
long double fld(long double a){ return a * 2.0L; }
```
```asm
fd:  movsd   %xmm0, -8(%rbp)     ; 参数 1 double 在 xmm0
     movss   %xmm1, -12(%rbp)    ; 参数 2 float 在 xmm1
     addsd   -8(%rbp), %xmm0
     ret                          ; 结果在 xmm0

fld: fldt    16(%rbp)            ; 参数走栈，不在寄存器
     fadd    %st(0), %st
     ret                          ; 结果在 st(0)
```

结构体那两条的差别:

```asm
struct{long a,b;} S16   -> movq -16(%rbp),%rax ; movq -8(%rbp),%rdx      两个成员直接进寄存器
struct{long a,b,c;} S24 -> movq %rdi,-40(%rbp) ; ... ; movq %rax,(%rcx)  一进门先把 rdi 里的隐式指针存好
```

逆向时看到 fld / fstp 就是有人在用 x87 或 long double，看到 movsd / addsd 才是常态。

### 名字修饰策略(Name-mangling)
函数名修饰规则(别名)是编译器在链接时为区分不同函数对函数名做不同的修饰。
若函数之间的调用不匹配，可能会导致堆栈异常或链接错误等问题，所以为了保证程序能正常执行，所有函数的调用约定均应一致。

#### Linux 的 Itanium C++ ABI
上面那套 `_name@number`、`@@YG` 是 MSVC 的规矩，Linux 上完全不用。GCC/Clang 走 Itanium C++ ABI，`_Z` 开头，后面依次是名字长度、名字、参数类型编码。

```sh
$ nm c1.o                      # C 编译
0000000000000000 T add
$ nm c2.o                      # C++ 编译，两个 add 重载
0000000000000014 T _Z3adddd
0000000000000000 T _Z3addii
000000000000002e T _ZN2ns3subEi
$ echo _Z3addii | c++filt
add(int, int)
$ echo _ZN2ns3subEi | c++filt
ns::sub(int)
```
读法:`_Z` 是标记，`3` 是接下来名字的长度，`add` 是名字，`ii` 是两个 int，`dd` 是两个 double，`N...E` 包住的是嵌套在命名空间或类里的名字。反解用 `c++filt`，或者直接 `nm -C`、`objdump -d --demangle`。

C 函数在 ELF 上没有修饰，符号就是裸名 `add`(macOS 的 Mach-O 才加前导下划线 `_add`)。`extern "C"` 的作用正是关掉 mangling，让 C 代码和 dlsym 能按名字找到函数。

对 pwn 的实际影响:IDA 里看到 `_Z` 开头就知道是 C++ 编的，filt 一下名字就出来了；ret2dlresolve 伪造符号表时，st_name 指向的字符串必须和真实符号一致，题目用 C++ 编译就得拼 `_Z6systemPKc` 而不是 `system`。

## 系统调用接口约定
系统调用是用户态进内核态的另一套接口，寄存器约定和上面的 call 不一样，单独记。

x86-64 走 `syscall` 指令:
- 调用号放 rax，参数依次放 rdi、rsi、rdx、r10、r8、r9(第 4 个是 r10，见上文 AMD64 那节的原因)
- 返回值在 rax。**rax 落在 -4095 到 -1 之间表示出错**，取负就是 errno；这个区间之外才是真正的返回值
- `syscall` 指令会破坏 rcx(存返回地址)和 r11(存 rflags)，链上别指望它们还留着

i386 走 `int 0x80`:调用号在 eax，参数依次 ebx、ecx、edx、esi、edi、ebp，返回值在 eax。调用号两边完全不同，表见 汇编。

一个容易踩的点:libc 的封装函数(`write`、`read` 这些)会把 rax 里的负返回值转成 -1，同时设置 `errno` 变量。直接内联汇编走 syscall 时这层转换不存在，`errno` 不会被动，得自己判 rax。实测:

```c
long r;
__asm__ volatile("syscall":"=a"(r):"a"(0L),"D"(-1L),"S"(buf),"d"(1L):"rcx","r11","memory");
printf("rax=%ld  errno=%d\n", r, errno);   /* rax=-9  errno=0 */
```
`read(-1, buf, 1)` 内核返回 -EBADF，也就是 -9。走 libc 的 `read()` 会看到返回 -1 且 errno=EBADF=9，走裸 syscall 只会看到 rax=-9。

写 ROP 链时这条会用到:`mprotect`、`read` 装 shellcode 这些调用得判返回值决定要不要重试，只看「非 0 就算成功」会错。

顺带一个反直觉的:x32 ABI 的调用号要在原号上加 `__X32_SYSCALL_BIT`(0x40000000)，只按调用号做沙箱白名单会被绕过，细节见 [沙箱机制详解](../linux-sandbox-seccomp/)。

### 相关
- [栈](../linux-stack-frame/) — 栈帧布局、call/ret/leave
- [数据布局](../data-layout/) — 结构体对齐、padding、按值传参的分类
- x86_64_CPU工作流 — 通用寄存器名称与常见用途
- [ROP](../rop-techniques/) — 64 位参数走寄存器，决定了 gadget 怎么找
- [ELF文件结构](../elf-file-structure/) — PLT/GOT 与动态链接
