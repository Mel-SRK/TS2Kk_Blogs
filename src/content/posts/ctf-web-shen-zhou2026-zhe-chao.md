---
title: 神舟2026 折潮 Writeup
description: 神舟 2026 Web 题折潮源码审计：从 ETag 泄露 drift 推导 AES-GCM 密钥，并在 ObjectInputFilter 白名单内构造自定义类反序列化调用链。
pubDate: '2026-10-31'
category: Write-ups
tags:
- CTF
- Web
- Writeup
- 赣网杯
cover: signal
---

2026 赣网杯线上预选赛 Web，200 分。附件是一套 JDK 17 源码加前端页面，服务用 `com.sun.net.httpserver` 直接起，入口类 `ctf.tide.Station`。

这篇只写到本地打通。比赛时平台把这道题记成我方已解，但真实 flag 没有留到我们手里，下面的 `flag{...}` 都是自测值，不是比赛 flag。

## 思路

页面上能取一颗白日舱，提交走 `/cast`。读源码可以看到三层：

1. `GET /` 的响应头带 `X-Station: <plate>` 和 `ETag: "<hex>"`。`Station.send()` 里 `ETag = House.tag()`，而 `House.tag()` 就是把 `House.shown` 十六进制化，`House.shown` 正是 drift 文件的四个字节。也就是说 ETag 直接泄露了 drift。
2. `House.drift() = House.fold(plate, shown)`，逐字节 `((signed(shown[i]) + plate[(i*3+1) % len]) ^ (0x5A + i*17))`，最后交换 `out[0]` 和 `out[2]`。拿到 drift 就能推所有派生值。
3. `TideKey.night(plate, drift)` 派生 `/cast` 的 AES-128 密钥，AAD 是 `plate || 0xC1 || 0x5A^0xC1 || drift`。

`/cast` 反序列化 `Capsule.open(...)`，带一个 ObjectInputFilter，只放行 `ctf.tide.*` 和 `java.lang.String`。所以不需要原生反序列化 gadget，用的就是题目自己那套类。

可达的调用链：

- `Bins.readObject()` 读 `count/items/tail`，当 `order.ready()`、`tail == order.seal()`、`items == [Plate, Sheet]` 时调用 `order.compare(items[0], items[1])`。
- `Order.compare()` 依次 `probe.touch(left)`、`probe.touch(right)`。
- `Probe` 的方法名由 `Ticks.wheel` 解码：`LEFT -> "ink"`、`RIGHT -> "folio"`、`MODE -> "pair"`。
- `touch(Plate)` 要求 `Plate.ink() == Label.cue(drift)`，通过后 `step = 1`；接着 `touch(Sheet)` 调 `Sheet.folio()`，把非空结果存进 `sink.keep(...)`。
- `Sheet.folio()` 只在名字等于 `Label.held(drift)` 时读 `<sheets>/<name>`，名字是 5 个字符、取自 `qwertyuiopasdfgh`，不含点斜杠，大小不超过 512。
- `TideMark.keep()` 要求 `roll == 0` 且 `witness == Label.witness(drift)`。
- `Cast.line()` 只有在 `watcher == Label.cue(drift)` 时才把 `mark.text()` 拼进返回行。

于是最终要构造一个 `Cast`，让它的 `mark` 和 `Probe.sink` 是同一个对象（靠序列化回引用共享），`Order.ready = true`、`Order.seal = 0xB3`（`0xC3 ^ 'p'`）、`TideMark` 带 `carry = true, roll = 0, witness = Label.witness(drift)`，`Bins` 里放 `Plate(Label.cue(drift))` 和 `Sheet(Label.held(drift))`。返回行会变成 `x | <cue> | <sheets 里那个文件的内容>`，也就是 flag 所在。

`/flag` 对应的 `Gauge.read()` 是诱饵，从允许的类里找不到能走到它的方法名。

## 复现

`exp.py` 是纯 Python，不依赖 Java：

1. `GET /`，从响应头或页面里取 `plate` 和 `ETag`，算出 drift。
2. 拿一份固定的 538 字节 Java 序列化模板，在固定偏移改 `cue`（出现两次）、`held`、`witness` 字节。长度都不变，所以 TC_REFERENCE 的句柄仍然有效。
3. 派生 key 和 AAD，AES-GCM 加密（12 字节 IV、128 位 tag、前缀 `0x01 0x17`），raw deflate，标准 base64。
4. `POST /cast`，从返回的 `line` 里抓 `flag{...}`。

本地实测，用假 drift 和自造的 `sheets` 文件：

```
$ ZC_DRYRUN=1 ctfrun sh run_local.sh
[*] base=http://127.0.0.1:18080 plate=HT-19C2 etag=11223344 drift=07303ff8
[*] cue=36d2 held=qtgud witness=0xcc tokenlen=436
[*] POST /cast -> 200 {"ok":true,"line":"x | 36d2 | flag{01234567-89ab-cdef-0123-456789abcdef}"}
[+] FLAG: flag{01234567-89ab-cdef-0123-456789abcdef}
```

换一组 plate 和 drift 再跑一遍同样通。这两条都是本地造的值。

## 未解决

- 真实靶机上 `sheets` 目录里放秘密文件的文件名要等于 `Label.held(drift)`，或者是指向 `/flag` 的同名软链。如果镜像里只有 `east.txt`，这条链读出来是空，得另找路径。
- 比赛时这道题被平台记为我们队已解，但没有留下 flag 文本，也没有对应的提交记录，这条利用链没有对真靶机验证过。

## 相关

- [神舟2026 赣网杯线上预选赛](../ctf-shen-zhou2026-summary/)
