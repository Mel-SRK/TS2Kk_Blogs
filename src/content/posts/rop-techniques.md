---
title: ROP链
description: 系统总结栈溢出 ROP 利用手法，涵盖 ret2text、ret2shellcode、ret2syscall、ret2libc、ret2csu、BROP、ret2dlresolve 与 SROP。
pubDate: '2026-01-01'
category: 技术
tags:
- PWN
- ROP
- Linux
- 栈溢出
cover: terminal
---

## ROP
返回导向编程(Return Oriented Programming)是当下在NX保护开启的主流攻击手法，目的是栈缓冲区溢出的基础上利用gadgets控制程序流
gadgets通常以ret结尾，现代开启了ASLR保护的系统中gadgets的地址并不固定，但其相对程序基址的偏移是固定的
## ret2text
溢出调用后门函数
## ret2shellcode
在有REX权限的情况下，篡改栈帧数据为shellcode
可以配合滑板指令(如x86下的0x90)增大攻击触发面
```python
shellcode = asm(shellcraft.sh()) #生成
payload = shellcode.ljust(0x8c,b'A') + p32(int(addr,16)) #左对齐填入
```
## ret2syscall
特殊的ROP,利用程序执行系统调用(操作系统提供给用户管理的接口，本质是内核函数代码以规范方式驱动)：x86通过int 0x80进行系统调用，amd64通过syscall指令进行系统调用(将系统调用号放入rax或eax并将参数放入指定的寄存器，在程序执行到`int 0x80`或`syscall`时触发系统调用)
- 32位系统调用：触发:int 0x80=>系统调用号:eax=>参数:ebx=>ecx=>edx=>esi=>edi=>ebp
- 64位系统调用：触发:syscall=>系统调用号:rax=>参数:rdi=>rsi=>rdx=>r10=>r8=>r9。第4个是 r10 不是 rcx，因为 syscall 指令执行时拿 rcx 存返回地址(好让 sysret 跳回来)、拿 r11 存 rflags，rcx 被占用了
## ret2libc
劫持程序控制流执行libc中的函数
操作系统的动态链接会把libc完整加载到内存中供所有程序调用，静态链接只提供了部分调用了的函数，但汇编指令更多更利于寻找Gadgets
动态链接的函数从未写入程序，只是在调用时获取对应函数的真实地址并保存(延迟绑定),所以也会导致我们只能调用已经执行过的函数的地址
ASLR保护只针对地址中间位进行随机，最低的 12 位不会发生变化(对齐到页框大小，12位对应常见的4KB),libc在github上有人进行[收集](https://github.com/niklasb/libc-database)
利用中我们可以优先泄露`__libc_start_main`的地址,之后获取libc版本，再进而获取system地址与`/bin/sh`等我们需要的地址，再次利用获取到的地址进行程序流的控制
## ret2csu
64位程序中，前六个参数由左到右放入寄存器rdi,rsi,rdx,rcx,r8,r9,当参数过多时很难找到部署寄存器值的gadget.但是有一些万能(或者说是基础的)gadget可以被利用起来共同达到目的。
`__libc_csu_init`函数是用来对libc进行初始化的
## ret2esp/ret2reg
传统shellcode中我们需要知道我们写入的shellcode的地址然后进行溢出才可以执行，但我们也可以直接利用包含指向shellcode地址的寄存器来调取shellcode(例如:`jmp esp`,`call esp`)
### ret2esp
经典漏洞，栈必须有执行权限(关闭NX保护才可以)由于esp始终指向栈顶，所以我们可以将返回地址覆盖为`jmp esp`或`call esp`的地址，紧随其后放置shellcode；当执行`ret`弹出并跳转到`jmp esp`时，`esp`恰好指向下一个栈槽（即shellcode的起始地址）。
- 将shellcode放置在EIP被破坏之后而不是栈中间可以确保函数执行期间的任意push或pop都不会干扰shellcode。
### ret2reg(register)
广义的ret2esp，若有某个函数会返回shellcode的存储地址，我们就可以利用`call eax`或者`jmp eax`等指令来获取shell。
我们可以利用ROPgadget寻找寄存器跳转地址:
```sh
ROPgadget --binary ./vuln --re "jmp|call" | grep -Ei "(eax|ebx|ecx|edx|esi|edi|esp|rax|rbx|rcx|rdx|rsi|rdi|rsp)"
```
---
## BROP
### 定义
Blind ROP，无法获取文件进行分析，只能通过大量测试获取远程服务的不同状态来判断获取需要的gadget从而控制程序流下载elf文件或直接进行攻击
在攻击中定义如下的三种栈上地址:
- Probe:探针
- Stop:不会使得程序崩溃的gadget地址
- Trap:导致程序崩溃的gadget地址
可以通过在栈上摆放不同顺序的三种地址结合程序运行状态(崩溃/不崩溃/卡住/返回数据等)来判断gadget
主要是要找到rdi,rsi,rdx,rax相关的gadget。通常程序启动时必须加载的__libc_csu_init中的一段gadget常被利用(就是前面re2csu利用的部分)。
### 基本思路
在BROP中，基本思路为:判断栈溢出长度(暴力枚举)=>Stack Reading(获取栈上数据泄露canaries以及ebp和返回地址)=>Blind ROP(找到足够多的gadgets来控制输出函数的参数并进行利用)=>Build the exploit(利用输出函数dump出程序方便更多gadgets的利用来写出最后的exploit)
### 实际利用方法
#### 栈溢出长度
直接从1开始暴力枚举到发现程序崩溃即可
#### Stack Reading
参考栈的经典布局:

<img src="../../images/posts/rop-brop-stack-reading-layout.png" alt="BROP Stack Reading 栈布局示意图" width="526" height="1085" loading="lazy" decoding="async">

canary的数值(其数值不受程序crash影响)可以通过暴力枚举获取，但是只是枚举所有的数值的话效率非常低，所以我们可以按字节进行爆破(不覆盖到后面的数值，一字节一字节进行爆破)

<img src="../../images/posts/rop-ctfwiki-stack-reading.png" alt="BROP Stack Reading 逐字节爆破示意" width="539" height="372" loading="lazy" decoding="async">

#### Blind ROP
最直接的write利用方式就是构造系统调用
```asm
pop rdi; ret
pop rsi; ret
pop rdx; ret
pop rax; ret
syscall
```
但想要在实际的环境中找到一个syscall几乎不可能，所以我们需要通过转换为找write的方式来获取
首先在libc_csu_init的结尾有一长串的gadgets,我们可以通过偏移来获取write函数的前两个参数的调用方法

<img src="../../images/posts/rop-ctfwiki-brop-gadget.png" alt="__libc_csu_init BROP gadget 偏移复用示意" width="532" height="279" loading="lazy" decoding="async">

然后便是通过plt来获取write的地址。需要注意**rdx只是用于控制输出程序字节长度的变量，只要非0即可**。一般rdx经常性的不为0但是为了更好的控制我们仍可以尽可能控制这个值，但是在程序中`pop rdx; ret`这样的指令几乎没有，所以可以通过执行strcmp来控制rdx。
然后便是寻找gadgets,由于我们暂未知道程序的样子，所以我们只能通过简单的控制程序的返回地址来进行盲猜，一般当程序跳转到一个地址之后会有三种情况:
- 程序直接崩溃
- 运行一段时间后崩溃
- 程序不崩溃
为了寻找合理的gadgets我们分为两步：
1. 寻找stop gadgets：当运行stop gadgets时程序会进入无限循环(最好可以回到入口`call main`)，因此攻击者可以始终连接(其实只要可以告诉攻击者这是一段gadgets便可)。之所以要寻找stop gadgets是因为当攻击者猜到某个gadgets后如果直接执行程序会在执行后跳转到下一个指令，如果该指令位于非法地址便会crash,这样就会导致程序看起来只是单纯crash了。

<img src="../../images/posts/rop-ctfwiki-stop-gadget.png" alt="BROP Stop Gadget 栈布局示意" width="559" height="380" loading="lazy" decoding="async">

但是我们如果布置了stop gadgets,我们在成功猜到一个gadgets时程序便不会马上崩溃
2. 下一步便是如何辨别这些gadgets的类型。我们可以通过栈布局和程序的行为来判断辨别，便需要利用之前定义的三种地址:
	- Probe:探针，我们要测试的地址(通常x64中我们可以从0x400000开始尝试，如果不成功很有可能便是程序打开了PIE或者程序是32位的)
	- Stop:stop gadgets
	- Trap:导致程序崩溃的地址
### 技巧
《Hacking Blind》的作者提出strcmp会使用rdx来记录待比较字符串的长度，所以通常我们需要找到:csu gadget,write,strcmp函数地址。
csu中这种一次性弹出6个寄存器的gadgets非常少见，所以我们可以在一定程度上锁定其pop的寄存器：

<img src="../../images/posts/rop-ret2csu-gadget-disasm.png" alt="ret2csu 万能 gadget 反汇编" width="532" height="368" loading="lazy" decoding="async">

此外这个gadgets还可以通过错位来生成`pop rsp`等这样的gadgets(机器码5c),可以使得程序崩溃也可以作为一个特征。
同时这个gadgets和上一个gadgets的偏移通常为`hex(0x04011ea-0x004011d0)=0x1a`
需要注意probe可能是一个stop gadget,我们可以在probe后面放一些trap地址，如果不崩溃那么probe便是一个stop gadget.
- probe,stop,traps可以找到ret或xor rax,rax;ret这样的gadgets
- probe,trap,stop,traps可以找到pop rax; ret或pop rdi; ret这样的gadgets
- probe,stop,stop,stop,stop,stop,stop,stop,traps可以找到pop 6个寄存器的gadgets
PLT定位:如图所示，plt表有着较为规整的结构。**PLT段是16字节对齐的(每一个plt表项都是16字节)**，并且可以偏移6个字节还能正常运行(此处为表项对应函数的解析路径，也就是解析函数的got地址的)，所以我们可以根据这些特性来定位PLT段，PLT通常就在0x400000开始不远的地方。

<img src="../../images/posts/rop-ctfwiki-brop-plt.png" alt="BROP PLT 表 16 字节对齐结构" width="425" height="253" loading="lazy" decoding="async">

此外，plt调用一般很难崩溃，所以我们找到了一系列长度为16且不会使程序崩溃的代码段的时候，便非常可能遇到了plt表，这时便可以进一步测试6字节前后偏移来判断我们处于plt的开头还是中间。
接下来便是寻找strcmp来控制rdx(不是所有的程序都会调用strcmp,在未使用strcmp的函数中，我们需要另想他法),通过我们之前找到的csu_gadgets我们可以控制strcmp的参数了(r12->edi->rdi;r13->rsi)。
给出两种地址的定义:
- readable:可读地址
- bad:非法地址
***注：在PIE未启动时(其实就是程序加载到内存的头)，0x400000的位置有7个非零字节存储文件属性(`\x7fELF`)，第八个字节为`\x00`***
strcmp定位:我们可以通过以下测试来确定plt中的是否是strcmp
- `strcmp(bad,bad)`：crash
- `strcmp(bad,readable)`：crash
- `strcmp(readable, bad)`：crash
- `strcmp(readable, readable)`：no crash 其中bad可以是0x0，readable可以是某个可读指针，如.text段中的地址。测试可能会把其他函数也找到，如strncmp和strcasecmp。
*注：但是直接从头把plt表扫一遍的方法比较麻烦，所以我们可以利用plt表项的慢路径(第一次解析时修补got表的路径)以及下一个表项的慢路径来覆盖return address*，这是因为slow path会主动把当前PLT表项的编号压到栈上然后进入统一的PLT0/动态解析流程，所以只需要知道一个合法plt表项就可以利用它的固定布局构造出连续的表项slow path形成扫描链(首个plt表项slow path地址依次+0x10便可)

write@plt定位:write的三个参数已经通过刚刚拿到的gadget控制，接下来可以爆破PLT表寻找能实现write功能的gadgets地址。唯一的困难是计算文件描述符。有两种方法:在单个ROP链中时要能够不同的文件描述连接多个 write 操作(rop chain)进行暴力破解;或者打开多个连接并使用较高的文件描述符号，判断他是否匹配。Linux默认限制进程最多同时打开1024个文件描述，这使得搜索空间很小。此外，POSIX标准要求新的文件描述符使用可用的最低值，因此在实践中搜索前几个文件描述符可以很好的工作。
puts@plt定位:控制rdi为程序头(`\x7fELF`)来对puts的plt进行爆破，一般的payload如下:
```python
payload = 'A'*length +p64(pop_rdi_ret)+p64(0x400000)+p64(addr)+p64(stop_gadget)
```
此时我们控制了输出函数便可以更好的了解文件的结构来开展后续攻击，如利用dup2或者execve等函数。一般接下来进行:
- 将socket输出重定向到标准输入输出
- 寻找/bin/sh的地址或者寻找一块可写内存将字符串写入到内存上
- 执行execve获取shell
### 漏洞构建
接下来便是漏洞构建，如果要直接攻击则需要在PLT表中继续找到dup2和execve这样的函数来执行攻击命令，通常需要以下步骤:
- 将socket连接重新定向到标准输入输出。攻击者可以使用dup2或close函数，其次是dup或fcntl(F_DUPFD)函数，这些经常在PLT表中。
- 在内存中找到`/bin/sh`的一种有效方式是从符号表内找到一个可写的内存区域例如environment、environ等，然后从攻击者的socket读取`/bin/sh`字符串到该地址。
- 执行shell时，如果execve不在PLT中，攻击者需要传输更多二进制文件来找到`pop rax;ret`和系统调用gadget.
另一种攻击方式是找到read函数，从基地址(通常是0x400000)开始读取，把整个进程空间dump下来，这样便可以直接获取整个elf文件进行分析（但最终目的都是找到.got地址进行函数地址的泄漏来获取libc版本进行进一步的利用）。
## ret2dlresolve
### 原理
在Linux中，程序使用`_dl_runtime_resolve(link_map_obj,reloc_offset)`来对动态链接的函数进行重定位，我们可以尝试控制对应的参数以及其对应地址的内容来控制解析的函数。
动态链接器在解析符号地址时使用的重定位表项，动态符号表，动态字符串都是从目标文件中的动态节`.dynamic`索引得到的.所以如果我们能够修改其中的某些内容使得最后动态链接器解析的符号是我们想要解析的符号便可以控制程序流
### 思路一：直接控制重定位表项相关内容
由于动态链接器在最后解析符号地址时，是依据符号名字进行解析的，偏移保存在`.dynsym`，所以我们可以直接修改动态字符串表`.dynstr`，比如把某个函数在字符串表中对应的字符串修改为目标函数的字符串.
但是动态字符串表和代码映射在一起，是只读的。此外动态符号表，重定位表都是只读的。但是若我们可以控制程序流，那我们就可以伪造合适的重定位偏移，从而调用目标函数。但是这种方法需要伪造重定位表项的同时伪造符号信息和字符串信息，还要确保动态链接器在解析过程中不出错
### 思路二：间接控制重定位表项相关内容
动态链接器会从`.dynamic`节中索引各个目标节，我们可以直接修改动态节中的内容来控制待解析符号对应的字符串来控制目标函数
### 思路三：伪造 link_map(`GOT[1]`)
由于动态链接器解析符号地址时主要依赖于link_map来查询相关地址。我们可以伪造link_map来控制程序执行目标
### 利用细节(2015-XDCTF_ret2dlresolve)
#### i386
`.dynamic`节是一个结构体数组，用于为动态链接器提供程序运行所需要的全部配置和元素信息。若`No RELRO`我们可以修改这里的内容进行利用

<img src="../../images/posts/rop-ret2dlresolve-dynamic.png" alt="ret2dlresolve .dynamic 节结构示意" width="737" height="760" loading="lazy" decoding="async">

通过利用`_dl_runtime_resolve(link_map_obj,reloc_offset)`函数实现,可以通过调用plt0(`.plt`的起始的16字节)作为跳板进行调用:
```c
PLT[0]:
    push   dword ptr [GOT + 4]    ; 对应 GOT[1]，把 link_map 指针压入栈中
    jmp    dword ptr [GOT + 8]    ; 对应 GOT[2]，跳入动态链接器的 _dl_runtime_resolve 函数
    nop                           ; 填充字节（对齐到 16 字节）
    nop
    nop
    nop
```
- 手动伪造的时候要注意对齐填充,比如Elf32_Sym的16字节:
```c
typedef struct {
    Elf32_Word    st_name;   // 4 字节
    Elf32_Addr    st_value;  // 4 字节
    Elf32_Word    st_size;   // 4 字节
    unsigned char st_info;   // 1 字节
    unsigned char st_other;  // 1 字节
    Elf32_Half    st_shndx;  // 2 字节
} Elf32_Sym;
```
Elf32_Rel:
```c
Elf32_Rel
 ├─ r_offset ──────────────→ GOT 写入位置
 └─ r_info
     ├─ 高24位（符号索引）→ Elf32_Sym
     │                         └─ st_name → 函数名
     └─ 低8位（重定位类型）→ 如何处理重定位
```
##### 版本符号
- `.dynsym`：每项 16 字节,保存符号信息。
- `.gnu.version`：每项 2 字节，保存对应符号的版本索引。
- 两者共用符号索引 `index`，但地址计算方式不同：
```c
sym = dynsym + index * 16;
ver = vernum + index * 2;
```
在调用动态链接器的时候会同步校验glibc的符号版本(`vernum`指向`.gnu.version`与`.dynsym`共用符号索引)，`vernum==null/0`的时候会跳过，我们可以通过移动Elf32_Sym的位置来控制ver读到的数据。
#### amd64

x86-64 下 `ret2dlresolve` 结构体改为 `Elf64_Sym`（24 字节）与 `Elf64_Rela`（24 字节），且 `vernum` 越界访问更容易触发段错误，实操中通常通过伪造 `link_map` 或在 `Partial RELRO` 下利用可写的 `.got.plt`、`.data` 与 `.bss` 完成利用。
## SROP
Sigreturn-Oriented Programming：利用类 Unix 系统的信号处理恢复机制（`rt_sigreturn`，x86-64 系统调用号为 `15` / 32 位 `sigreturn` 为 `119`）。当触发 `sigreturn` 系统调用时，内核会从当前用户栈顶读取伪造的 `Signal Frame`（在 pwntools 中可用 `SigreturnFrame()` 构造）一次性恢复几乎所有寄存器（包括 `rax`、`rdi`、`rsi`、`rdx`、`rsp`、`rip` 等），非常适合 gadget 极少的小程序。

常见目标往往是直接使用汇编编写的程序，无 libc 等动态库，程序极小、入口为 `_start`。到手检查信息：
```sh
file pwn            -> ELF64, statically linked, not stripped
readelf -h          -> Type: EXEC(不是 DYN，即无 PIE)
readelf -S          -> 只有 .text/.rodata/.data/symtab，没有 .dynsym
没有 PT_GNU_STACK  -> 栈可执行
```

## JOP 与 COP
ROP 是 x86 上的学习重点，但 JOP 和 COP 同样不能忽视。三者原理类似，区别在于 gadget 的连接方式：

|技术|全称|核心控制方式|典型结尾|
|---|---|---|---|
|**ROP**|Return-Oriented Programming|利用 `ret` 串联 gadget|`ret`|
|**JOP**|Jump-Oriented Programming|利用 `jmp` / `call` 串联 gadget|`jmp` / `call`|
|**COP**|Call-Oriented Programming|利用 `call` 串联 gadget|`call`|
