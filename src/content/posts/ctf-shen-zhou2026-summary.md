---
title: 神舟2026 赣网杯线上预选赛
description: 2026 赣网杯线上预选赛赛后总览，汇总已解 8 题的题解索引与未解 4 题的卡点复盘。
pubDate: '2026-10-31'
category: Write-ups
tags:
- CTF
- 赣网杯
- 赛事总结
cover: signal
---

2026-10-31 09:50 到 11:50，平台 12 题，我队解出 8 题（平台记录：1400 分，第 42 名）。

## 已解

| 题 | 类 | 分 | flag | 题解 |
|---|---|---|---|---|
| anneal | Pwn | 300 | `flag{8qqLh3toLPgj0YCdK7dV40fCdAT2p39p}` | [神舟2026-anneal](../ctf-pwn-shen-zhou2026-anneal/) |
| night_shift | Pwn | 100 | `flag{m0T4DnNFYfNyqF0VsqPyQ2APWywMn8y5}` | [神舟2026-night_shift](../ctf-pwn-shen-zhou2026-night-shift/) |
| rev1 | Reverse | 100 | `flag{oac6dabo3cdac95b}` | [神舟2026-rev1](../ctf-reverse-shen-zhou2026-rev1/) |
| rev2 | Reverse | 200 | `flag{bac80acc1da24aa47b6a30f5ef683345}` | [神舟2026-rev2](../ctf-reverse-shen-zhou2026-rev2/) |
| epitaph | Reverse | 300 | `flag{e3566e46-73b9-458b-8cbd-2fec043d8ef6}` | [神舟2026-epitaph](../ctf-reverse-shen-zhou2026-epitaph/) |
| reused_chalk | Crypto | 100 | `flag{a_reused_nonce_writes_the_private_key}` | [神舟2026-reused_chalk](../ctf-crypto-shen-zhou2026-reused-chalk/) |
| 折潮 | Web | 200 | 未留存 | [神舟2026-折潮](../ctf-web-shen-zhou2026-zhe-chao/) |
| 旧新闻 | Web | 100 | 未留存 | 无 |

## 未解

| 题 | 类 | 分 | 卡点 |
|---|---|---|---|
| 封档处 | Web | 300 | `render.php` 模板名有校验、斜杠被拦；`desk/fetch.php` 要按印章规则算 stamp 编号；线索指向 `sites-enabled` 和库房 `keys` 目录，没接上 |
| ECC_AGENT | Crypto | 200 | 场景实例实际已死（TCP 通但无响应），唯一配额被占，没真正开打。思路是 ECDSA nonce 复用 |
| 可恶的马赛克 | Misc | 200 | 128 帧动态马赛克，帧相位对齐没走完 |
| receipt | Web | 100 | 早期让出场景配额，未回排 |
