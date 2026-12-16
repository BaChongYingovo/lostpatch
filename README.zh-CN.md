# LostPatch

**AI 把文件改坏了，还没来得及提交？会话日志里可能还留着上一版。**

[试用示例](https://bachongyingovo.github.io/lostpatch/) · [下载离线网页](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/LostPatch.html) · [下载命令行版](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/lostpatch.mjs) · [English](README.md)

LostPatch 从 Codex、Claude Code 和 DeepSeek Harness 已有的本地记录里查找旧稿。事故发生后才装也来得及。选中一个版本，核对差异，再另存副本。

<a href="https://bachongyingovo.github.io/lostpatch/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/recovery-zh.png">
    <img src="assets/demo-zh.gif" alt="购物车结算逻辑被一行 return 0 覆盖，从写入记录与补丁中找回旧稿并另存副本。">
  </picture>
</a>

[下载 18 秒中文演示](https://github.com/BaChongYingovo/lostpatch/releases/download/v0.1.1/LostPatch-zh-CN.mp4) · [查看静态图](assets/recovery-zh.png)

## 先试一次

打开[示例](https://bachongyingovo.github.io/lostpatch/)。这是一组专门编写的演示数据，原本能正常结算的购物车突然只会返回零。

1. 选「覆盖前」，查看 Claude Code 写入时留下的旧稿。
2. 选「补丁重建」，查看从另一个 Codex 会话独立拼出的同一份代码。
3. 点「原文」，再点「下载副本」。核对下载的文本后再使用。

页面没有统计脚本，也不会上传日志。**不要把真实日志贴进 Issue 或发给陌生人**，里面可能含有私有代码、对话和密钥。

## 只记得文件名

1. 下载 [LostPatch.html](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/LostPatch.html)，断网打开。
2. 点「搜索文件夹」，填入文件名，例如 `cart.ts`。重名时可以填 `src/cart.ts` 缩小范围。
3. 选择对应工具的会话目录。例如选 `~/.codex/sessions/`，就能跨日期查找。浏览器会让本页访问所选目录下的文件，请只选要查的会话文件夹。
4. 核对项目路径和版本，点「下载副本」。点「清空列表」回到示例。

网页只读取 JSONL 日志，结果里只保留匹配项。浏览器没有文件夹入口时，点「打开日志」或直接拖入会话文件。每次选择都会替换当前列表。

### 用命令行搜

装有 Node 和 npm 时，直接搜你记得的文件名。首次运行从 GitHub 下载工具，日志留在本机。

```sh
npx --yes --ignore-scripts "github:BaChongYingovo/lostpatch#v0.4.0" cart.ts
```

离线使用请下载 [lostpatch.mjs](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/lostpatch.mjs)，推荐使用 Node 24。在下载目录里执行同样的搜索，不需要安装依赖或配置 API 密钥。

```sh
node lostpatch.mjs cart.ts
```

第一次搜索只列版本信息。文件重名时可以搜 `src/cart.ts`，也可以加 `--from ./saved-logs` 限定目录。下面两步保留原有搜索条件，把 `ID` 替换成列表里的编号。

```sh
node lostpatch.mjs cart.ts --show ID
node lostpatch.mjs cart.ts --save ID --out cart.recovered.txt
```

保存遇到同名文件会拒绝覆盖。程序不会执行记录里的命令，也不会根据记录里的文件路径去读写你的项目。

| 工具 | 默认位置 | 可能留下的内容 |
| --- | --- | --- |
| Codex | `~/.codex/sessions/` 和 `~/.codex/archived_sessions/` | 新增文件的正文、修改片段，有时还包括删除前的原文 |
| Claude Code | `~/.claude/projects/` | 覆盖前的原文、完整读取、写入和编辑 |
| DeepSeek Harness | `~/.dsh/sessions/` | 完整的带行号读取、写入和编辑，含 OPS 和 v4 压缩日志 |

Windows 的 `~` 代表用户主目录。命令行支持 `CODEX_HOME` 和 `CLAUDE_CONFIG_DIR`。网页内置了备用解码器，浏览器不支持 Zstandard 也可以预览压缩日志。大量文件和压缩帧校验请用命令行版。

## 整个文件都删了呢？

在[示例](https://bachongyingovo.github.io/lostpatch/)里选 `coupon.ts`，可以看到「删除前」。即使文件在本次会话开始前就已存在，Codex 删除时也可能记下全文。我们用[两版 CLI 做了实测](RECOVERY.md#a-file-the-agent-only-deleted)。通过终端命令删除的文件可能没有这份记录。

## Claude Code 的会话日志也丢了呢？

本机可能还留着 Claude Code 的[检查点](https://code.claude.com/docs/en/checkpointing)。在原项目根目录下执行，或传入当时的完整绝对路径。原文件已经不在也能查。

```sh
node lostpatch.mjs src/cart.ts --claude-backups
node lostpatch.mjs src/cart.ts --claude-backups --save ID --out cart.recovered.txt
```

这个模式只检查 `~/.claude/file-history/` 或 `CLAUDE_CONFIG_DIR/file-history`。查备份目录的副本时加 `--from /path/to/file-history`。路径和大小写要与原来一致。显示的是备份文件的修改时间，选用前请核对正文。[备份命名规则](DESIGN.md#claude-code-backup-lookup)来自实际观察，将来可能变化。

## 找不到整份文件，还有机会找回几行吗？

在示例里选择 `tax.ts`，切换「被删原文」和「原始改动」。前者可以单独保存旧代码 `return 5`，无需从 JSON 或补丁里手工剥离。

```sh
node lostpatch.mjs tax.ts --show ID --part 1
node lostpatch.mjs tax.ts --save ID --part 1 --out tax.fragment.txt
```

每段连续删除的行或被替换的原文各有自己的编号，从 1 开始。互不相邻的片段不会被拼接。补丁无法证明最后一行是否以换行符结尾。去掉 `--part` 可以查看原始改动。

## 在 Codex 里使用

可选的 [LostPatch 技能包](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/lostpatch-skill.zip) 内置了同一个命令行程序。先查看[技能说明](SKILL.md)，再把压缩包中的 `lostpatch` 文件夹放进 Codex 技能目录，例如 `~/.agents/skills/`。如果已有同名安装，请先保留原版。新开一个会话，先用演示数据试用。

> 用 $lostpatch 只查内置示例。找回 cart.ts 被覆盖前的版本，另存成一份新的文本文件，用补丁重建的结果核对一下。

## 这些结果能信到什么程度

我们在真实 Codex 会话里[做了一次受控演练](RECOVERY.md)。一个未提交的测试文件经历三版修改，中间版本需要从补丁重建。导出后三版都与当时记录的哈希一致。这次演练不能推算日常恢复率。

**用过 v0.3.0 查 Codex 桌面端记录？** 建议用当前版重查。旧版可能[重复应用同一次修改](RECOVERY.md#when-the-same-edit-appears-twice)，导致后续版本缺失。

| 标记 | 如何理解 |
| --- | --- |
| `snapshot` | 日志里直接保存了一份完整文本。读取记录可能改变了换行格式。 |
| `replay` | 在同一日志、同一路径的旧版上应用了记录中的编辑。外部改动可能没有留下痕迹。 |
| `fragment` | 缺少原稿、存在多处匹配或内容冲突。只能作为找回代码的线索，不能拿来替换整份文件。 |
| `?` | 无法确认是否真的执行过，包括从 JavaScript 包装代码中静态取出的补丁。 |

不同日志中的版本可以并排查看，重建时各自独立。明确失败或没有回执的调用会跳过。日志缺失的字节无法凭空找回，纯终端命令、二进制内容、已清理的会话都有可能无解。也请检查编辑器本地历史、Git 和备份。

**找到想要的那一版了吗？** 欢迎[反馈找回结果](https://github.com/BaChongYingovo/lostpatch/issues/new?template=recovery-report.md)。只找回一部分、没有找到、看似找回但核对后发现不对，都值得告诉我们。反馈是公开的，请勿附上文件、日志或路径。

## 更多用法

```sh
node lostpatch.mjs --demo
node lostpatch.mjs cart.ts --from ./one.jsonl --from ./more --json
node lostpatch.mjs cart.ts --limit 100
```

`--json` 输出版本信息和扫描统计，文件路径也可能包含个人信息。退出码 `0` 表示找到候选，`1` 表示没找到，`2` 表示参数错误或输入出错且没有可用结果。扫描不完整时有额外提示。移动日志后请重新查询编号。

普通 JSONL 需要 Node 20 以上，压缩记录需要支持 `createZstdDecompress` 的 Node 版本。下载后可核对[校验值](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/SHA256SUMS)。[原理与边界](DESIGN.md)和[贡献指南](CONTRIBUTING.md)中提供了复验方法。

[MIT 许可](LICENSE)
