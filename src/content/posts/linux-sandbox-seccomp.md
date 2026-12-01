---
title: 沙箱机制详解（Linux）
description: 系统梳理 Linux 沙箱栈（seccomp BPF、capabilities、namespaces、Landlock 与 LSM）的原理、绕过边界与审计实测。
pubDate: '2026-10-08'
category: 技术
tags:
- Linux
- 沙箱
- seccomp
- 保护机制
cover: observatory
featured: true
---

## 定义

**沙箱（sandbox）**：一组内核机制的集合，用来把不受信代码的能力限制在预设策略之内。它不是一个具体功能，而是一类做法的总称。

CTF 里说"沙箱保护"通常只指其中一项：**seccomp 系统调用白名单**。这个叫法不准确，真正的沙箱栈是多项叠加：

```
uid/gid 最小化 + capabilities 丢弃 + no_new_privs
  + namespaces(mnt/pid/net/user/uts/ipc/cgroup/time)
  + chroot/pivot_root + 挂载选项 + rlimit + cgroup
  + seccomp 白名单 + LSM 策略
```

内核官方也明确区分两者：seccomp 文档写着"系统调用过滤**不是**沙箱，它只是给沙箱开发者用的一个构件"（原文：System call filtering isn't a sandbox. It provides a clearly defined mechanism for minimizing the exposed kernel surface.）。而 Landlock 文档则直接把它产出的东西叫沙箱（原文：makes it possible to create safe security sandboxes as new security layers）。

相关：常见保护 · [ASLR与PIE](../aslr-and-pie/) · [Canary保护原理](../stack-canary/)

## 沙箱的三类目的

理解沙箱机制的关键是分清它想干什么。所有机制都能塞进下面三类：

| 目的                           | 含义                 | 代表机制                                                       |
| ---------------------------- | ------------------ | ---------------------------------------------------------- |
| 缩面（attack surface reduction） | 让进程能触达的内核代码变少      | seccomp、Syscall User Dispatch、`io_uring_disabled` 等 sysctl |
| 降权（least privilege）          | 即使被完全控制，手里也没有值钱的权限 | capabilities、no_new_privs、rlimit、LSM 策略                    |
| 隔离（isolation）                | 看不到也影响不到别的进程与资源    | namespaces、chroot/pivot_root、挂载选项、cgroup、microVM           |

seccomp 只属于第一类，而且只覆盖"系统调用入口"这一个点。

## 概念速查

| 机制                    | 一句话                             | 生效时机      | 怎么查                                          |
| --------------------- | ------------------------------- | --------- | -------------------------------------------- |
| seccomp               | 系统调用白名单（BPF 程序）                 | 运行时安装     | `seccomp-tools dump ./pwn`                   |
| capabilities          | 把 root 切成独立的权限位                 | 运行时       | `grep ^Cap /proc/<pid>/status`               |
| no_new_privs          | 让 execve 不再给予新权限                | 运行时（继承）   | `grep NoNewPrivs /proc/<pid>/status`         |
| Syscall User Dispatch | 按代码区域拦截 syscall                 | 运行时       | `cat /proc/sys/kernel/syscall_user_dispatch` |
| namespaces            | 把全局资源虚拟成每份                      | 运行时       | `ls -l /proc/<pid>/ns/`                      |
| chroot/pivot_root     | 改变进程看到的根目录                      | 运行时       | `ls -l /proc/<pid>/root`                     |
| cgroup v2             | 按组限制资源用量                        | 运行时       | `cat /proc/<pid>/cgroup`                     |
| rlimit                | 每进程的资源上限                        | 继承        | `ulimit -a`                                  |
| LSM                   | 统一策略框架（MAC/Yama/Landlock 都挂在这里） | 运行时/整机    | `cat /sys/kernel/security/lsm`               |
| ASLR                  | 随机化地址（**属于缓解，不是沙箱**）            | 每次 execve | `cat /proc/sys/kernel/randomize_va_space`    |

## seccomp

### 是什么

seccomp 让进程为"进来的系统调用"指定一条过滤器。过滤器是一个 BPF 程序，能看到系统调用号和参数。

> 出处：内核文档 seccomp_filter。原文：Seccomp filtering provides a means for a process to specify a filter for incoming system calls. The filter is expressed as a Berkeley Packet Filter (BPF) program.

两个模式：

| 模式 | 版本 | 行为 |
| --- | --- | --- |
| `SECCOMP_MODE_STRICT` | Linux 2.6.23 | 只允许 read、write、_exit、sigreturn 四个调用，其它调用直接终止线程（单线程进程则整个进程被 SIGKILL）。注意**不含** exit_group |
| `SECCOMP_MODE_FILTER` | Linux 3.5 | 用户自己的 BPF 决定策略，CTF/容器/浏览器都用这个 |

安装接口：`prctl(PR_SET_SECCOMP, mode, ...)`（编号 22）或 `seccomp(SECCOMP_SET_MODE_FILTER, flags, ...)`（系统调用号 317，Linux 3.17+，是 prctl 的超集，多了 flags）。

### 过滤器看到的数据

```c
struct seccomp_data {
    int   nr;                   // 系统调用号
    __u32 arch;                 // 架构，AUDIT_ARCH_*，x86_64 是 0xc000003e
    __u64 instruction_pointer;  // 发起调用的指令地址
    __u64 args[6];              // 六个参数的寄存器值
};

struct sock_filter {            // 每条指令 8 字节
    __u16 code;                 // 操作码：LD/JEQ/RET...
    __u8  jt;                   // 条件成立时向下跳过几条指令
    __u8  jf;                   // 不成立时向下跳过几条指令
    __u32 k;                    // 立即数
};

struct sock_fprog {
    unsigned short len;         // 指令条数
    struct sock_filter *filter;
};
```

常见 code 值：`0x20` = LD、`0x15` = JEQ、`0x06` = RET。反汇编时看到这三个就够了。

### 六条关键性质

| 性质           | 说明                                                                           | 出处                                                                             |
| ------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 不能解引用指针      | 只能看参数的数值，看不到指针指向的内容，所以无法按路径或内容做策略                                            | 内核文档：BPF programs may not dereference pointers                                 |
| 没有 TOCTOU 窗口 | 策略在系统调用入口一次性判定，不存在"检查完再被换掉"的窗口                                               | 内核文档：makes it impossible ... to fall prey to time-of-check-time-of-use attacks |
| 指令限制         | 不支持 BPF_H/BPF_B，只能按 4 字节读写；访问 seccomp_data 用 BPF_ABS 寻址，偏移须 4 字节对齐           | man 7 seccomp                                                                  |
| 容量上限         | 单条过滤器最多 4096 条指令；单线程所有过滤器合计最多 32768 条，每条已存在的过滤器另计 4 条开销                      | man 7 seccomp（BPF_MAXINSNS / MAX_INSNS_PER_PATH）                               |
| 挂载粒度是线程      | 归调用线程所有；fork/clone 的子任务继承，execve 保留；同进程其它线程要 `SECCOMP_FILTER_FLAG_TSYNC` 才同步 | man 7 PR_SET_SECCOMP(2const) / seccomp                                         |
| 不可移除         | 装上只能再叠加，不能撤销；模式不能再改回去                                                        | man 7 seccomp：EINVAL A secure computing mode has already been set              |

安装前提：进程必须有 `CAP_SYS_ADMIN`，或已设置 `no_new_privs`，否则返回 EACCES。原因见内核文档：防止无特权进程装一个恶意过滤器，再 execve 一个 setuid 程序把它带进高权限上下文。

### 返回值（动作表）

返回值 32 位 = 动作（高 16 位）+ 数据（低 16 位）。数值取自本机 `/usr/include/linux/seccomp.h`。

| 动作                      | 数值         | 行为                                                                                              |
| ----------------------- | ---------- | ----------------------------------------------------------------------------------------------- |
| `KILL_PROCESS`          | 0x80000000 | 整个进程立即终止（4.14+），退出状态是 SIGSYS（**不是** SIGKILL）                                                    |
| `KILL_THREAD`（= `KILL`） | 0x00000000 | 只终止发起调用的线程                                                                                      |
| `TRAP`                  | 0x00030000 | 发 SIGSYS，不执行调用。siginfo 里 si_code=SYS_SECCOMP，si_syscall/si_arch 指出尝试的调用号与架构，si_errno 取数据的低 16 位 |
| `ERRNO`                 | 0x00050000 | 不执行调用，直接返回 -data 作为 errno                                                                       |
| `USER_NOTIF`            | 0x7fc00000 | 转发给用户态监督进程决定（5.0+），没有监督者时返回 ENOSYS                                                              |
| `TRACE`                 | 0x7ff00000 | 通知 ptrace 跟踪者（PTRACE_EVENT_SECCOMP）后再决定，没有跟踪者返回 ENOSYS                                          |
| `LOG`                   | 0x7ffc0000 | 记录后照常执行（4.14+）                                                                                  |
| `ALLOW`                 | 0x7fff0000 | 执行                                                                                              |

多过滤器叠加时取优先级最高的动作（KILL_PROCESS 永远最高）；同优先级时取最近安装的那条的数据部分。未知动作值按 KILL_PROCESS 处理，这就是 `SECCOMP_GET_ACTION_AVAIL` 存在的原因。

### 已知绕过点

| 绕过点                   | 原理                                                             | 出处                                                                                  |
| --------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 不检查 arch              | 同一架构上存在多套调用约定（x86_64 的 syscall / i386 的 int 0x80 / x32），调用号会重叠 | 内核文档 Pitfalls：Always check the arch value!                                          |
| x32 ABI               | x32 的调用号 = 原号 + `__X32_SYSCALL_BIT`(0x40000000)，只按 nr 拒绝会被绕过   | man 7 seccomp；本机 /usr/include/asm/unistd_x32.h                                      |
| 内核 < 5.4 的 nr 512–547 | 老内核错误允许这一段编号，造成 x32/64 语义混淆；5.4 之后直接返回 ENOSYS                  | man 7 seccomp                                                                       |
| 允许 ptrace             | ptrace 的 TRACE 机制可被跟踪者用来放行/改写调用                                | 内核文档：sandboxes MUST NOT allow use of ptrace；man 1 firejail 也直说 ptrace 可完整绕过 seccomp |
| USER_NOTIF 监督进程       | 监督者要读被监督进程的内存，TOCTOU 又回来了，必须在决策前一次读完                           | 内核文档 seccomp_filter                                                                 |
| vDSO                  | clock_gettime/gettimeofday/time 等有纯用户态实现，过滤器看不到                | man 7 seccomp                                                                       |
| io_uring              | 队列项由内核在处理环时完成，不走调用线程的 syscall 入口（**此条为分析，非文档结论**）              | 内核文档对 io_uring_disabled 只写"缩小攻击面"                                                   |
| 过滤后调 libc             | 白名单只留 read/write 时，printf 内部要内存会触发 brk/mmap 而被杀                | 本机实测，见文末                                                                            |

### 怎么读出白名单

```bash
seccomp-tools dump ./pwn                      # 跑起来并反汇编过滤器
seccomp-tools dump ./pwn -f raw -o pwn.bpf    # 存原始字节
seccomp-tools disasm pwn.bpf                  # 反汇编回来
seccomp-tools emu -q pwn.bpf execve           # 不真跑，直接问某个调用的结论
seccomp-tools dump -p <pid>                   # 已运行进程（需 root；走 PTRACE_SECCOMP_GET_FILTER，内核 4.4+）
grep Seccomp /proc/<pid>/status               # 0=关 1=strict 2=filter，Seccomp_filters 是条数
```

dump 的原理：fork 子进程 → PTRACE_TRACEME → exec 目标；父进程在系统调用边界停住，看到 `prctl(PR_SET_SECCOMP)` 或 `seccomp(2)` 且返回值为 0 时，从被调试进程内存里读 sock_fprog 指向的 BPF 再反汇编。所以它只能看到**运行时真的装上**的过滤器，二进制里有 prctl 调用不算数。三个前提：本地能跑、满足程序运行所需环境（例如 cwd 下要有 flag 文件）、ptrace 没被别的沙箱挡住（本机 ctfrun 里带 `--allow-debuggers` 才允许）。

## capabilities

把一个"全有全无"的 root 切成独立开关。

> 出处：man 7 capabilities。原文：Starting with Linux 2.2, Linux divides the privileges traditionally associated with superuser into distinct units, known as capabilities, which can be independently enabled and disabled. Capabilities are a per-thread attribute.

本机头文件里共 41 个（位 0..40，`CAP_LAST_CAP = CAP_CHECKPOINT_RESTORE`）。常用编号：

```c
CAP_DAC_OVERRIDE    = 1    绕过文件读/写/执行权限检查
CAP_DAC_READ_SEARCH = 2    只读方向的绕过 + 目录搜索权限
CAP_SETUID          = 7    任意设置 uid
CAP_NET_ADMIN       = 12   网络配置（路由、接口、防火墙）
CAP_NET_RAW         = 13   raw socket，自己构造报文
CAP_SYS_MODULE      = 16   加载内核模块（等价于拿到内核态）
CAP_SYS_CHROOT      = 18   允许 chroot
CAP_SYS_PTRACE      = 19   跟踪/读写其它进程内存
CAP_SYS_ADMIN       = 21   挂载、命名空间、大量 sysctl，沙箱审计里看到它基本等于没有沙箱
```
五个集合（`/proc/<pid>/status` 里的五行）：

| 集合                  | 含义                                                                       |
| ------------------- | ------------------------------------------------------------------------ |
| Permitted（CapPrm）   | 能力上限清单。丢掉的能力**不能再拿回来**，除非 execve 一个 setuid-root 程序或带 file capability 的程序 |
| Effective（CapEff）   | 内核实际用来做权限检查的那一份                                                          |
| Inheritable（CapInh） | execve 后可被继承的集合                                                          |
| Bounding（CapBnd）    | 硬上限，限制 execve 时能获得什么能力；Linux 2.6.25 起是每线程属性                              |
| Ambient（CapAmb）     | Linux 4.3+，跨 execve 保留；不变量：既在 Permitted 又在 Inheritable 才能进 Ambient       |

怎么查、怎么减：

```bash
grep ^Cap /proc/<pid>/status     # 五个集合的位图
capsh --print                    # 当前进程的能力解读
getpcaps <pid>                   # 指定进程
prctl(PR_CAPBSET_DROP, ...)      # 逐位丢 bounding set
capset()                         # 设置 permitted/effective
```

沙箱里丢能力（Docker 的 `--cap-drop=ALL`、firejail 的 `--caps.drop=all`）解决的是"即使拿到代码执行也过不去 DAC、不能加载模块"这件事。反面同样重要：**user namespace 能让非特权进程凭空拿到一套新的能力**，见下面 namespaces 一节。

## no_new_privs

一个位，管住 execve 的提权。

> 出处：内核文档 no_new_privs。要点：execve 可能给新程序父进程没有的权限（setuid/setgid 程序、file capabilities）；no_new_privs（Linux 3.5 起）让这一行为失效，且一旦设置就跨 fork/clone/execve 继承、**不可撤销**。设置后 setuid/setgid 位不再改 uid/gid，file capabilities 不再进入 permitted 集合，LSM 也不会在 execve 后放松约束。

边界：它只管 execve。不涉及 execve 的权限变更（例如有权限的进程自己调 setuid）它管不了。

与 seccomp 的关系：seccomp filter 会跨 execve 保留，所以无特权用户只有设置了 no_new_privs 才被允许安装 filter。

## namespaces

隔离这一支，也是"轻量虚拟化"这个词的来源。

> 出处：man 7 namespaces。原文：A namespace wraps a global system resource in an abstraction that makes it appear to the processes within the namespace that they have their own isolated instance of the global resource. ... One use of namespaces is to implement containers.

八种类型（资源一列抄自 man 7 namespaces 的类型表）：

| 类型      | API 标志          | 隔离的资源                   |
| ------- | --------------- | ----------------------- |
| Mount   | CLONE_NEWNS     | 挂载点                     |
| PID     | CLONE_NEWPID    | 进程号                     |
| User    | CLONE_NEWUSER   | 用户与组 ID、root 目录、密钥、能力   |
| UTS     | CLONE_NEWUTS    | hostname 与域名            |
| IPC     | CLONE_NEWIPC    | System V IPC、POSIX 消息队列 |
| Network | CLONE_NEWNET    | 网卡、协议栈、端口               |
| Cgroup  | CLONE_NEWCGROUP | cgroup 根目录视图            |
| Time    | CLONE_NEWTIME   | 启动时钟与单调时钟               |

API：`unshare(2)` / `clone(2)` 的 CLONE_NEW* 标志、`setns(2)`、`/proc/<pid>/ns/*`；工具是 unshare 和 nsenter。

```bash
ls -l /proc/self/ns/     # 本机实测：8 种都在，另有 pid_for_children、time_for_children 两个"子进程视角"句柄
```

持久化技巧：把 `/proc/<pid>/ns/<类型>` 这个文件 bind mount 到文件系统上，就钉住了命名空间引用，进程退出也不会消失（容器实现的基础）。

### user namespace 为什么单列

> 出处：man 7 user_namespaces。原文：a process can have a normal unprivileged user ID outside a user namespace while at the same time having a user ID of 0 inside the namespace; in other words, the process has full privileges for operations inside the user namespace, but is unprivileged for operations outside the namespace.

拿到 namespace 内的 CAP_SYS_ADMIN 能做什么，man 7 capabilities 给了具体清单：可以创建 bind mount，并挂载 /proc、/sys、devpts、tmpfs 这几类文件系统。这就是"非特权用户 → userns → 能力 → 挂载能力 → 攻击内核接口"这条链的起点。

本机实测：`/proc/sys/kernel/unprivileged_userns_clone = 1`（允许非特权创建 userns）、`/proc/sys/user/max_user_namespaces = 122651`。

### 配套的访问控制：挂载选项

namespace 只给"视图"，不给"约束"。约束来自挂载选项：

| 选项 | 作用 |
| --- | --- |
| nosuid | 忽略挂载点内文件的 setuid/setgid 位 |
| nodev | 不解释设备文件 |
| noexec | 不允许执行 |
| ro | 只读 |

```bash
findmnt -o TARGET,OPTIONS,PROPAGATION     # 或 cat /proc/<pid>/mountinfo
```

只做 bind mount 而漏了 nosuid，沙箱内就可能靠 setuid 程序提权。

## chroot 与 pivot_root

`chroot(2)` 改变进程看到的根目录，`pivot_root(2)` 是容器换根的正规做法。chroot 不是安全边界：进程只要还持有沙箱外的目录 fd，就能 `fchdir(fd)` 回到原根，再 `chroot(".")` 把根套回去。（fchdir 逃逸是通用技巧，本次未找到一手文档原句。）

## cgroup v2 与 rlimit

```bash
cat /proc/<pid>/cgroup                        # 本机：0::/... 说明是 v2 统一层级
cat /sys/fs/cgroup/cgroup.controllers         # 本机：cpuset cpu io memory hugetlb pids rdma misc dmem
ulimit -a                                     # rlimit 现状
```

cgroup 的定义：内核特性，把进程组织成层级组，限制并监控它们的资源用量，接口是 cgroupfs 伪文件系统，跟踪与限额由各资源子系统（memory、CPU 等）实现（出处：man 7 cgroups）。

它限制的是"资源量"而不是"访问权"，和沙箱的另外两类目的正交：`pids.max` 防 fork bomb、`memory.max` 防 OOM 拖垮宿主、`cpu.max` 防占满 CPU。

rlimit 与 cgroup 的区别：rlimit 是每进程的静态上限（RLIMIT_NOFILE、RLIMIT_NPROC、RLIMIT_AS、RLIMIT_CORE、RLIMIT_CPU 等），cgroup 是按组的计量与限额。

## LSM（策略型机制）

### 框架

LSM（Linux Security Module）是内核在访问决策点留的钩子框架。

> 出处：内核 LSM 文档。原文：The primary users of the LSM interface are Mandatory Access Control (MAC) extensions which provide a comprehensive security policy. Examples include SELinux, Smack, Tomoyo, and AppArmor.

> 同页：列表见 `/sys/kernel/security/lsm`，逗号分隔，**总是**包含 capability 模块；顺序就是检查顺序：capability 永远第一，然后是若干"次要"模块（如 Yama），最后是那一个"主要"模块（如 SELinux）。

```bash
cat /sys/kernel/security/lsm
# 本机实测：capability,landlock,lockdown,yama,bpf
```

也就是说本机没有 SELinux / AppArmor 在生效，真正起作用的是 Landlock、Yama、Lockdown 和 BPF LSM。

### 各成员

| 成员 | 管什么 | 本机状态 |
| --- | --- | --- |
| SELinux / AppArmor / Smack / Tomoyo | 系统级 MAC 策略（按标签或路径裁定访问） | apparmor 包装了、模块加载了，但服务 disabled、securityfs 未挂载、**未出现在 LSM 列表**，即未启用 |
| Yama | ptrace 的范围 | 生效，ptrace_scope = 1 |
| Landlock | 非特权自我沙箱（文件系统、网络） | 生效 |
| Lockdown | 限制内核对自身的修改 | 在列表中（具体语义本次未核实） |
| BPF LSM | 用 eBPF 写策略 | 在列表中 |

### Yama：ptrace_scope 四档

> 出处：内核文档 Yama。定义原文：Yama is a Linux Security Module that collects system-wide DAC security protections that are not handled by the core kernel itself.

| 值 | 含义 |
| --- | --- |
| 0 | 传统行为：同 uid 且 dumpable 的进程之间可以 PTRACE_ATTACH |
| 1 | 受限：只能跟踪自己的后代进程；被跟踪方可用 `prctl(PR_SET_PTRACER, ...)` 指定允许的调试者 |
| 2 | 只有带 CAP_SYS_PTRACE 的进程能用 ptrace |
| 3 | 完全禁止；**设置后不能再改回** |

本机 = 1，所以 firejail 里跑 gdb 需要 `--allow-debuggers`。

### Landlock：非特权自我沙箱

> 出处：内核文档 landlock。目标原文：The goal of Landlock is to enable restriction of ambient rights (e.g. global filesystem or network access) for a set of processes. ... it makes it possible to create safe security sandboxes as new security layers ... Landlock empowers any process, including unprivileged ones, to securely restrict themselves.

规则模型：一条规则描述"对某个对象做某个动作"，一组规则组成 ruleset，用来限制**执行它的那个线程及其未来的子进程**。规则有两类：文件系统规则（对象是文件层级）和网络规则（对象是 TCP/UDP 端口；TCP 自 ABI v4，UDP 自 v10）。

明确的限制（这些是文档原文，别当成"大概"）：

| 限制 | 原文要点 |
| --- | --- |
| 不能改文件系统拓扑 | 受文件系统限制的线程不能 mount 或 pivot_root；但 **chroot 不被拦** |
| 特殊文件系统拦不住 | 不来自用户可见文件系统的对象（管道、socket）经 `/proc/<pid>/fd/*` 访问无法限制；nsfs 经 `/proc/<pid>/ns/*` 也无法限制 |
| 层数上限 | 最多叠加 16 层 ruleset，超了返回 E2BIG |
| ioctl 限制只对新打开的 fd 生效 | `LANDLOCK_ACCESS_FS_IOCTL_DEV` 只作用于新打开的设备文件，stdin/stdout/stderr 这类已存在的 fd 不受影响 |
| 只能收紧 | 必须自己调用，不能替别的进程装 |

## ASLR：对照项，不是沙箱

放在这里是为了划清界限：ASLR 是**缓解**，不是沙箱。它不减少任何能力，只增加地址不确定性，一旦地址泄露就失效。

> 出处：内核文档 sysctl/kernel。`randomize_va_space` 取值：0 = 关闭随机化；1 = 随机化 mmap base、stack、VDSO 页（因此共享库被加载到随机地址，PIE 程序的代码起始位置也随机）；2 = 额外加入堆随机化。（本机 = 2）

它和 PIE 是两件独立的东西。本机实测（同一程序的 PIE 与非 PIE 两版各跑三次，再用 `setarch -R` 关掉 ASLR）：

| 组合 | 代码地址 | 栈地址 |
| --- | --- | --- |
| 非 PIE + ASLR 开 | 固定 0x401146 | 每次不同 |
| 非 PIE + ASLR 关 | 固定 0x401146 | 固定 |
| PIE + ASLR 开 | 每次不同 | 每次不同 |
| PIE + ASLR 关 | 固定 0x555555555149 | 固定 |

另外实测非 PIE 时 libc 基址依然每次不同（7f2198000000 / 7f4ff6c00000 / 7f8dff600000），因为 mmap 区域的随机化与 PIE 无关。

一个常见笔误需要纠正：**ASLR 由内核在 execve 时施加，不是链接器实现的**；链接器负责的是把程序编译成 PIE（位置无关代码）。两者的分工见 [ASLR与PIE](../aslr-and-pie/)。

## 隔离强度谱系

| 档位 | 代表实现 | 隔离对象 | 备注 |
| --- | --- | --- | --- |
| 纯策略 | seccomp / capabilities / LSM / rlimit | 能调用的接口 | 共享内核 |
| 操作系统级虚拟化 | namespaces + cgroups + caps + seccomp（容器） | 资源视图 | 共享内核 |
| 用户态内核 | gVisor（runsc，OCI 运行时） | 系统调用语义 | 官方自述：用内存安全语言实现的应用内核，跑在用户态，提供强隔离层 |
| microVM | Firecracker | 独立内核，共用 KVM | 官方自述：为多租户容器与函数服务设计的轻量虚拟机，隔离强于传统容器、速度与资源效率接近容器 |
| 完整虚拟机 | QEMU/KVM、Xen | 独立内核 + 硬件虚拟化 | 未核实细节 |
| 硬件隔离 | TEE（SGX/SEV/TDX） | 宿主内核不参与 | 未核实细节 |

前两档共享同一个内核，所以隔离强度的理论上限就是"内核没有可利用漏洞 + 策略没写错"。

## 现实产品怎么组合

| 产品 | 组合方式 |
| --- | --- |
| Docker | 默认 seccomp profile 是白名单：默认动作 SCMP_ACT_ERRNO、返回 EPERM，并显式声明 x86/x32 子架构；官方文档说它挡掉 300+ 个调用里的约 44 个。实测其 default.json 中 `io_uring` 出现 0 次，即默认被挡 |
| Chrome / ChromiumOS | 渲染进程 2012 年起用 seccomp-bpf；ChromiumOS 的 Minijail 策略里用参数过滤禁止 W\|X 内存（`mmap: arg2 in ~PROT_EXEC \|\| arg2 in ~PROT_WRITE`） |
| systemd | `SystemCallFilter=` 做白名单/黑名单；文档提醒多 ABI 环境下要配 `SystemCallArchitectures=native`，否则可借其它 ABI 绕过 |
| firejail | `--seccomp` 是**黑名单**（默认列表），与 Docker 的白名单相反 |

## 逃逸面速查

| 层 | 可攻击点 | 原因 |
| --- | --- | --- |
| seccomp | 不查 arch / x32 / 老内核 nr 512–547 | 多套调用约定下调用号重叠 |
| seccomp | 允许 ptrace | TRACE 机制可被跟踪者利用 |
| seccomp | 参数只能看数值 | 想按路径做策略必然有空洞 |
| seccomp | USER_NOTIF 监督进程的 TOCTOU 与实现 bug | 它要读被监督进程的内存 |
| 其它入内核路径 | vDSO、vsyscall、io_uring | 不走"线程从 syscall 入口进来"那条路径 |
| capabilities | CAP_SYS_ADMIN、CAP_SYS_MODULE、CAP_SYS_PTRACE、CAP_DAC_* | 分别对应挂载/内核模块/进程注入/文件权限 |
| namespaces | userns 允许非特权创建 | 能自己造出 namespace 内的能力 |
| namespaces | 挂载选项漏 nosuid/nodev/noexec | 视图有隔离、约束没跟上 |
| 资源 | 没有 pids/memory 上限 | 拖垮宿主 |
| 其它 | `/proc` 暴露、core_pattern 这类可写的执行入口 | 本机 core_pattern 是管道形式（`\|/usr/lib/systemd/systemd-coredump ...`），写它需要 CAP_SYS_ADMIN |

三条共性：沙箱挡不住它已经拥有的东西（已打开的 fd、已持有的凭据、已放行的调用）；挡不住内核漏洞；实际失效最常见的原因是策略写错，而不是被精巧绕过。

## 审计清单

```bash
grep ^Cap /proc/<pid>/status                  # 能力位
capsh --print; getpcaps <pid>                 # 能力的可读解读
ls -l /proc/<pid>/ns/; lsns                   # 命名空间
cat /sys/kernel/security/lsm                  # 启用了哪些 LSM
cat /proc/sys/kernel/yama/ptrace_scope        # ptrace 范围
seccomp-tools dump ./pwn                      # 系统调用白名单
grep Seccomp /proc/<pid>/status               # seccomp 模式与层数
cat /proc/sys/kernel/unprivileged_userns_clone /proc/sys/user/max_user_namespaces
cat /proc/<pid>/cgroup /sys/fs/cgroup/cgroup.controllers
findmnt -o TARGET,OPTIONS,PROPAGATION         # 挂载选项
cat /proc/sys/kernel/io_uring_disabled /proc/sys/kernel/core_pattern /proc/sys/kernel/kptr_restrict
ulimit -a
```

本机基线（普通用户、无容器），可以当成"没有沙箱长什么样"的参照：

```
CapEff = 0，CapBnd = 0x1ffffffffff（位 0..40 全在）
LSM = capability,landlock,lockdown,yama,bpf（无 SELinux/AppArmor）
yama ptrace_scope = 1
unprivileged_userns_clone = 1，max_user_namespaces = 122651
Seccomp = 0，Seccomp_filters = 0
io_uring_disabled = 0，kptr_restrict = 0
cgroup v2 统一层级，控制器 cpuset cpu io memory hugetlb pids rdma misc dmem
```

## 与 CTF 的对应

| 机制 | 在题里的样子 |
| --- | --- |
| seccomp 白名单 | 最常见的"沙箱题"，dump 出来判断是 ret2shell 还是 ORW |
| capabilities | 少数题会给（给了 CAP_DAC_READ_SEARCH 就是提示可以直接读 flag） |
| namespaces | 容器逃逸题里出现，pwn 里少见 |
| Syscall User Dispatch | 极少数题用它做拦截，看到 prctl 参数不像 seccomp 时留意 |
| ASLR / NX / Canary / PIE | 与沙箱正交，决定的是"怎么拿到执行流"，不是"拿到之后能干什么" |

一句话：缓解决定怎么进去，沙箱决定进去之后能干什么，隔离决定逃出去要打谁。

## 参考

- seccomp BPF（内核文档）：https://docs.kernel.org/userspace-api/seccomp_filter.html
- No New Privileges Flag（内核文档）：https://docs.kernel.org/userspace-api/no_new_privs.html
- Landlock（内核文档）：https://docs.kernel.org/userspace-api/landlock.html
- Syscall User Dispatch（内核文档）：https://docs.kernel.org/admin-guide/syscall-user-dispatch.html
- Yama（内核文档）：https://docs.kernel.org/admin-guide/LSM/Yama.html
- LSM 总览（内核文档）：https://docs.kernel.org/admin-guide/LSM/index.html
- sysctl/kernel 各条目（内核文档）：https://docs.kernel.org/admin-guide/sysctl/kernel.html
- seccomp(2) 手册：https://man7.org/linux/man-pages/man2/seccomp.2.html
- PR_SET_SECCOMP(2const)：https://man7.org/linux/man-pages/man2/PR_SET_SECCOMP.2const.html
- capabilities(7)：https://man7.org/linux/man-pages/man7/capabilities.7.html
- namespaces(7) / user_namespaces(7) / cgroups(7)：https://man7.org/linux/man-pages/man7/
- proc_pid_status(5)（Seccomp 字段）：https://man7.org/linux/man-pages/man5/proc_pid_status.5.html
- Docker seccomp：https://docs.docker.com/engine/security/seccomp/ ；默认 profile：https://github.com/moby/profiles/blob/main/seccomp/default.json
- Chromium 沙箱公告：https://blog.chromium.org/2012/11/a-safer-playground-for-your-linux-and.html
- ChromiumOS 沙箱指南：https://www.chromium.org/chromium-os/developer-library/guides/development/sandboxing/
- gVisor：https://gvisor.dev/docs/ ；Firecracker：https://firecracker-microvm.github.io/
- 本机文件：/usr/include/linux/seccomp.h、prctl.h、capability.h、asm/unistd_64.h、asm/unistd_x32.h
- 本机手册：man 1 firejail、man 5 systemd.exec

## 本文实测记录

1. seccomp（0xGame_26 题目）：`ctfrun timeout 10 seccomp-tools dump ./pwn -f raw -o pwn.bpf` 后 disasm/emu。白名单为 read(0)、write(1)、exit(60)、exit_group(231)，其余 KILL；execve/openat/dup2/mmap/socket/sendfile/prctl 全部 KILL。该二进制 `sock_fprog.len` 写成 10 但实际只有 9 条指令，所以 dump 出来是 80 字节，尾部 8 字节是栈上跟来的 0。
2. 动作语义：只放 write/exit_group 时调 getpid，进程被 SIGSYS 杀死，退出码 159（=128+31）；把 read 换成 ERRNO\|EPERM 时 read 返回 -1、errno=1，进程正常退出。过滤器生效后 printf+strerror 触发 brk(NULL) 被杀。
3. /proc 字段：沙箱外 Seccomp 0/0；ctfrun（firejail）内 Seccomp 2、Seccomp_filters 5。
4. ASLR 四格实验与 libc 基址随机化，见上文表格。
5. 各类 sysctl 与 LSM 列表读数见审计清单。
