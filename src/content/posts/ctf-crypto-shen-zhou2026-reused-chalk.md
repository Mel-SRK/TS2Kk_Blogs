---
title: 神舟2026 reused_chalk Writeup
description: 神舟 2026 密码题 reused_chalk 题解：利用 Schnorr 变体签名中的 nonce 复用恢复私钥，并通过 SHA-256 密钥流解密 flag。
pubDate: '2026-10-31'
category: Write-ups
tags:
- CTF
- Crypto
- Writeup
- 赣网杯
cover: observatory
---

2026 赣网杯线上预选赛 Crypto，100 分。附件是一个 `signatures.json`，里面写着签名方案和两条签名。

## 思路

方案是 Schnorr 变体，签名式 `s = k + H(r|message) * x mod q`，`H` 用 SHA-256，输入是十进制 `r`、一个竖线、原文，取模 q。

两条公告签名用了同一个 `r`，也就意味着同一个 nonce `k`。两式相减 k 被消掉：

```
s1 - s2 = (H1 - H2) * x  (mod q)
x = (s1 - s2) * (H1 - H2)^(-1)  (mod q)
```

拿到私钥后，flag 是把 `encrypted_flag_hex` 和一个重复的 `SHA-256(str(x))` 异或。注意是重复 32 字节摘要，不是链式再哈希，链式写到第二个块就全花了。

## 验证

- `g^x mod p` 等于 `public_key`。
- 用恢复出的 `x` 反算 `k = s1 - H1*x mod q`，`g^k mod p` 等于 `r`，证明 nonce 复用的假设成立。

## exp

```python
import json, zipfile, hashlib

d = json.loads(zipfile.ZipFile('signatures.zip').read('signatures.json'))
p, q, g = int(d['p']), int(d['q']), int(d['g'])
s1, s2 = d['signatures'][0], d['signatures'][1]

def H(sig):
    return int(hashlib.sha256(f"{sig['r']}|{sig['message']}".encode()).hexdigest(), 16) % q

h1, h2 = H(s1), H(s2)
x = ((int(s1['s']) - int(s2['s'])) * pow(h1 - h2, -1, q)) % q
assert pow(g, x, p) == int(d['public_key'])

enc = bytes.fromhex(d['encrypted_flag_hex'])
seed = hashlib.sha256(str(x).encode()).digest()
ks = (seed * (len(enc) // 32 + 1))[:len(enc)]
print(bytes(a ^ b for a, b in zip(enc, ks)).decode())
```

## flag

```
flag{a_reused_nonce_writes_the_private_key}
```

## 相关

- [神舟2026-rev1](../ctf-reverse-shen-zhou2026-rev1/)
