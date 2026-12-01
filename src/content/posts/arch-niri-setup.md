---
title: Arch + Niri 环境配置
description: ThinkPad T14 Gen 4（AMD）上的 Arch Linux + Niri + Noctalia 桌面环境全栈配置、Kanshi 多屏切换与暗色主题统一方案。
pubDate: '2026-10-03'
category: 技术
tags:
- Linux
- Arch
- Wayland
- Niri
- 环境配置
cover: terminal
---

当前主力机 ThinkPad T14 Gen 4（AMD）的环境描述。

## 硬件与系统

| 项    | 值                                                                 |
| ---- | ----------------------------------------------------------------- |
| 机型   | ThinkPad T14 Gen 4，型号 21K4S0QD00                                  |
| BIOS | R2FET70W (1.50)                                                   |
| CPU  | AMD Ryzen 7 PRO 7840U，8 核 16 线程                                   |
| 核显   | Radeon 780M（Phoenix APU，无独显），amdgpu + mesa 26.2.4 + vulkan-radeon |
| 内存   | 32G（可用 29Gi）                                                      |
| 硬盘   | WD PC SN810 NVMe 512G：p1 1G vfat → `/boot`，p2 475.9G ext4 → `/`   |
| 无线   | Qualcomm QCNFA765，另有 RJ45（enp1s0f0）                               |
| 电池   | 充电阈值 40–80，见 Linux内核电源相关配置修改备记                                |

- 系统：Arch Linux rolling，内核 7.2.8-arch1-2，1827 个包（其中 AUR 34 个）
- 交换：无 swap 分区，4G zram（zstd）
- locale `zh_CN.UTF-8`，键位 us
- 电源策略用 power-profiles-daemon（noctalia 的性能/省电切换依赖它的 D-Bus 接口，TLP 未装也不该装）

## 桌面栈

三层结构，登录 → 合成器 → 外壳：

| 层 | 组件 | 说明 |
| --- | --- | --- |
| 登录 | greetd（vt1）+ noctalia-greeter-git | SDDM 已停用；`/etc/greetd/config.toml` 里 `noctalia-greeter-session` |
| 合成器 | niri 26.04 | 滚动平铺，配置 `~/.config/niri/config.kdl` + `noctalia.kdl` |
| 外壳 | noctalia 5.2.1（extra 包，C++ 重写版） | 状态栏、启动器、锁屏、通知、剪贴板、壁纸、媒体/亮度全归它管 |

被这一套取代的旧组件：waybar（已卸载）、mako（已卸载，留着会抢通知的 D-Bus 名）、fuzzel/swaylock（还装着，配置里已不用）、cliphist（v5 自带剪贴板历史，不再需要）。

启动流程：greetd → noctalia-greeter → 用户会话跑 `niri.service`，niri 的 `spawn-at-startup` 拉起 `swaybg`（壁纸打底）和 `noctalia`。

### 显示

| 输出 | 模式 | 缩放 | 位置 |
| --- | --- | --- | --- |
| eDP-1（内屏 2240x1400） | 2240x1400@60.002 | 1.35 | x=2560，y=0 |
| DP-1（外接 HKC G27H2Max） | 2560x1440@200 | 1 | 0,0，`focus-at-startup` |

外接切换只有一条链路：`kanshi.service` 按 profile 声明式切换，**一次下发同时开关两块屏**——docked（DP-1 开 2560x1440@200、eDP-1 disable）/ mobile（只开 eDP-1，2240x1400@60.002、scale 1.35），热插拔自动应用，`~/.config/kanshi/config` 里的 profile 内容与上表一致。

之前并行的 `niri-internal-off.service`（每 2 秒轮询 sysfs 再下发 niri IPC 的守护脚本）已于 2026-10-03 停用：实测拔线恢复全部由 kanshi 完成，它自 09-23 起只在登录瞬间动作过（运行中零补救），却常驻 0.6% 单核，并存在"外接物理连着但输出被关时连内屏一起熄"的风险。脚本留在 `~/.local/bin/niri-internal-off.py` 当手动诊断用（`--status` / `--once --dry-run`），归档在 `My_config/niri-internal-off/`。

### 空闲与锁屏

swayidle/swaybg 的 systemd 单元已经不存在，空闲交给 noctalia 内置（`~/.local/state/noctalia/settings.toml` 的 `[idle]`）：

- 600s 锁屏
- 660s 熄屏（走 niri 的 DPMS，不断开 output）
- 900s 锁屏并挂起

手动锁屏 `Super+Alt+L`（等价于 `noctalia msg session lock`）。锁屏界面自带时钟/天气/系统监控小组件，背景是模糊的桌面。

### 输入法

fcitx5，布局 us，方案 keyboard-us / pinyin / **qingjian**（默认，轻笺，AUR `fcitx5-qingjian-git`，后端 `qingjian-server.service`）。

- X11 候选框有专门窗口规则（`open-floating` + `open-focused false`），否则微信里切输入法会闪一下然后打不出中文
- `classicui.conf`：`Theme=default-dark`、`UseDarkTheme=True`，跟随系统暗色

### 主题与暗色

没有统一的"系统暗色开关"，是几层各自配的：

| 层 | 位置 | 关键值 |
| --- | --- | --- |
| GTK3/4 | `~/.config/gtk-{3,4}.0/settings.ini` | `gtk-theme-name=Adwaita`、`gtk-application-prefer-dark-theme=true` |
| gsettings | `org.gnome.desktop.interface` | `color-scheme=prefer-dark`、`gtk-theme=Adwaita` |
| Electron/Chromium | `~/.config/environment.d/gtk-dark.conf` | `GTK_THEME=Adwaita:dark`（冒号形式，写成 `Adwaita-dark` 会被当成亮色） |
| Chromium 本体 | `~/.config/chromium-flags.conf` | `--enable-features=WebUIDarkMode --dark-mode` |
| Qt | `~/.config/environment.d/qt-theme.conf` + `~/.config/qt6ct/qt6ct.conf` | `QT_QPA_PLATFORMTHEME=qt6ct`，配色用 noctalia 生成的 `colors/noctalia.conf` |

noctalia 主题为 `builtin=Ayu` + 社区配色 `GitHub Dark`，`mode=dark`，`source=community`；它会按模板给 alacritty / btop / cava / gtk3 / gtk4 / niri / qt 等自动生成配色文件，所以改主题色只需在 noctalia 里改这一处（niri 的强调色通过 `noctalia.kdl` 引入）。

其他 `~/.config/environment.d/`：
- `java-awt.conf`：`_JAVA_AWT_WM_NONREPARENTING=1`（niri 下 Java Swing 空白窗口的修复）
- `libreoffice.conf`：`SAL_USE_VCLPLUGIN=gtk3`
- `xwayland-satellite.conf`：`DISPLAY=:0`

### 剪贴板、密钥与通知

- 通知与剪贴板都是 noctalia 自己实现（`org.freedesktop.Notifications` 属于 noctalia），不再需要 mako/dunst
- 剪贴板历史持久化依赖 Secret Service：`org.freedesktop.secrets` 由 `pass-secret-service` 提供，数据落在 `~/.password-store/secret-service`
- `pam-gnupg` 已接入 greetd 的 PAM，配合 `gpg-agent.service`/`keyboxd.service`，登录时解锁 GPG 私钥，省掉 pass 的二次口令
- 剪贴板面板 `Mod+B`

### X11 兼容

`xwayland-satellite.service` 常驻，`environment.d` 里写死 `DISPLAY=:0`。微信、HMCL 之类没迁到 Wayland 的应用靠它。

## 软件

界面应用都由 noctalia 以 systemd 服务拉起（`launch_apps_as_systemd_services`，对应 `app-xxx@*.service`）。

- 终端与编辑：alacritty、tmux、zsh（p10k）、neovim、helix；~~waybar~~ 已由 noctalia 取代
- 浏览器：firefox（默认）、chromium
- 笔记：obsidian（本知识库）
- 通讯：微信（`/opt/wechat`）、linuxqq、discord
- 安全与逆向：ghidra（+ ghidra-mcp）、ida-free、pwndbg、firejail（样本沙箱）
- 虚拟机与容器：libvirt + qemu（KVM）、virtualbox、docker
- 媒体与创作：mpv、obs-studio、kdenlive、blender、gimp、drawio-desktop
- 办公：libreoffice-still（含 zh-cn）、okular
- 游戏：steam、protonup-qt、wine
- 下载与工具：motrix、librepods（AirPods）、app2unit

常用键位（`config.kdl`，Mod = Super）：`Mod+T` 终端、`Mod+D` 启动器、`Mod+E` 文件管理器、`Mod+B` 剪贴板、`Mod+O` 总览、`Alt+A` 截图、`Super+Alt+L` 锁屏、`Mod+Shift+P` 熄屏、`Mod+1..9` 工作区。

## 配置路径

| 用途 | 路径 |
| --- | --- |
| niri 主配置 / 配色 | `~/.config/niri/config.kdl`、`~/.config/niri/noctalia.kdl` |
| noctalia 声明式配置 | `~/.config/noctalia/config.toml` |
| noctalia GUI 状态（优先级更高） | `~/.local/state/noctalia/settings.toml` |
| 显示 profile | `~/.config/kanshi/config` |
| 麦克风静音 LED | `~/.local/bin/micmute-led-sync.sh` |
| 已退役的手动工具 | `~/.local/bin/niri-internal-off.py`（归档在 `My_config/niri-internal-off/`） |
| 环境变量（GTK/Qt/Java/LO） | `~/.config/environment.d/*.conf` |
| 壁纸 | `~/Pictures/wallhaven`（定时自动切换，内屏/外屏各自有默认图） |
| dotfiles 备份 | GitHub `Mel-SRK/My_config` |

## 维护要点

- 改 noctalia 前先看 `~/.local/state/noctalia/settings.toml`：GUI 里点过的选项会写在这里，优先级高于 `config.toml`，配置"改不动"通常是被它覆盖
- 改 niri 配置先 `niri validate`，再 `niri msg action load-config-file`（没有 `reload-config` 这个命令）
- 暗色出问题先查 GTK_THEME 那条：Electron 系（obsidian、sidra）只认冒号形式
- 内屏的自动熄灭现在只由 kanshi 负责：手动 `niri msg output eDP-1 on` 不会再被自动收回，要临时双屏直接开就行，热插拔后 kanshi 会再按 profile 收回
- 熄屏用的必须是 `niri msg action power-off-monitors`，`niri msg output eDP-1 off` 会真的断开 output，连带杀掉 xwayland 和所有 X11 应用
- 开机前几秒的灰底来自 niri 的 `layout.background-color`（`#1a1b26`），等 swaybg/noctalia 起来就覆盖掉
