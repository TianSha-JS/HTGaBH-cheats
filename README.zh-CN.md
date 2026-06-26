# HTG 黑洞修改工具

[English](README.md)

Steam 游戏 **"How To Grow a Black Hole"** (App ID: 4562150) 的修改器。

通过 **Chrome DevTools Protocol (CDP)** 连接游戏的 Electron 渲染进程，直接向 React 状态树派发修改，实现内存级数据修改。

## 环境要求

- [Node.js](https://nodejs.org/) v18+
- 游戏以调试模式运行

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 以调试模式启动游戏

**方式 A** — 运行批处理文件（如果 Steam 安装路径不是 `D:\Steam`，需先编辑文件内的路径）：

```bash
htg_debug_launcher.bat
```

**方式 B** — 手动启动：

```bash
"<你的Steam路径>\How To Grow a Black Hole\How To Grow a Black Hole.exe" --remote-debugging-port=9222 --remote-allow-origins=*
```

**方式 C** — 通过 Steam 启动选项：

1. Steam 中右键游戏 → 属性 → 启动选项
2. 输入：`--remote-debugging-port=9222 --remote-allow-origins=*`
3. 正常启动游戏即可

### 3. 使用修改工具

```bash
# 查看当前游戏状态
node htg_cheat.js read

# 修改数值
node htg_cheat.js energy 999999        # 吸积能量
node htg_cheat.js curvature 9999       # 曲率
node htg_cheat.js mass 1e30            # 黑洞质量
node htg_cheat.js runtime 999999       # 最长回合时间（秒）

# 一键最大化所有数值
node htg_cheat.js max-all

# 所有升级拉满
node htg_cheat.js upgrades

# 通过点号路径修改任意字段
node htg_cheat.js set run.diskMatter 999999
node htg_cheat.js set permanent.research.collapse-protocols true
node htg_cheat.js set run.feedSources.meteoroids.unlocked true

# 实时监控（Ctrl+C 停止）
node htg_cheat.js watch
```

## 全部命令

| 命令 | 说明 | 默认值 |
|------|------|--------|
| `read` | 查看当前游戏状态 | — |
| `energy [数值]` | 设置吸积能量 | 999999 |
| `curvature [数值]` | 设置曲率 | 9999 |
| `mass [数值]` | 设置黑洞质量 (kg) | 1e30 |
| `runtime [秒数]` | 设置最长回合时间 | 99999 |
| `max-all` | 一键最大化所有数值 | — |
| `upgrades` | 全部 19 种升级设为 100 级 | — |
| `set <路径> <值>` | 通过点号路径修改任意字段 | — |
| `watch` | 实时监控游戏状态 | — |

## 其他工具

### htg_save_editor.js

通过 Electron IPC 存档 API 读写游戏数据（另一种实现方式）：

```bash
node htg_save_editor.js read           # 读取状态
node htg_save_editor.js mass 1e30      # 修改质量
node htg_save_editor.js energy 999999  # 修改能量
node htg_save_editor.js curvature 9999 # 修改曲率
node htg_save_editor.js max-upgrades   # 全部升级拉满
node htg_save_editor.js unlock-all     # 解锁全部尺度
node htg_save_editor.js set <路径> <值>
```

### htg_inject.js

底层 CDP 注入工具，用于探索游戏内部结构：

```bash
node htg_inject.js keys     # 列出所有 window 属性
node htg_inject.js status   # 读取游戏状态
node htg_inject.js exec <js> # 在渲染进程执行任意 JS
```

## 已测试字段

以下字段已通过 `htg_cheat.js` 验证可以生效：

| 字段 | 类型 | 说明 |
|------|------|------|
| `run.blackHoleMass` | number | 黑洞质量，即时生效 |
| `run.accretionEnergy` | number | 吸积能量，即时生效 |
| `permanent.curvature` | number | 曲率，即时生效 |
| `permanent.upgrades.*` | number | 全部 19 种升级，范围 0-100 |
| `lifetime.longestRunSeconds` | number | 最长回合时间 |
| `lifetime.longestCollapsedRunSeconds` | number | 最长坍缩回合时间 |
| `run.elapsedSeconds` | number | 当前回合时长，需配合 runStartedAt |
| `run.runStartedAt` | number | 回合开始时间戳（毫秒） |
| `lifetime.highestMassEver` | number | 历史最高质量 |
| `lifetime.totalCollapses` | number | 总坍缩次数 |
| `lifetime.totalMassEarned` | number | 总质量收益 |
| `lifetime.totalEnergyEarned` | number | 总能量收益 |

## 可修改的完整字段列表

### 当前回合 (`run.*`)

| 字段 | 说明 |
|------|------|
| `run.blackHoleMass` | 黑洞质量 (kg) |
| `run.accretionEnergy` | 吸积能量 |
| `run.diskMatter` | 盘物质 |
| `run.diskQuality` | 盘质量 |
| `run.diskPressure` | 盘压力 |
| `run.elapsedSeconds` | 当前回合时长 (秒) |
| `run.runStartedAt` | 回合开始时间戳 |

### 永久进度 (`permanent.*`)

| 字段 | 说明 |
|------|------|
| `permanent.curvature` | 曲率点 |
| `permanent.upgrades.*` | 19 种升级（0-100） |
| `permanent.research.*` | 21 种研究（true/false） |
| `permanent.dustUnlocked` | 尘埃是否解锁 |

### 终身统计 (`lifetime.*`)

| 字段 | 说明 |
|------|------|
| `lifetime.longestRunSeconds` | 最长回合时间 |
| `lifetime.highestMassEver` | 历史最高质量 |
| `lifetime.totalCollapses` | 总坍缩次数 |
| `lifetime.totalCurvatureEarned` | 总曲率收益 |
| `lifetime.totalEnergyEarned` | 总能量收益 |
| `lifetime.totalMassEarned` | 总质量收益 |
| `lifetime.totalPlaySeconds` | 总游戏时间 |
| `lifetime.fastestCollapseSeconds` | 最快坍缩时间 |
| `lifetime.peakOverchargeEver` | 最高过载峰值 |

### 食物源 (`run.feedSources.*`)

每个食物源支持以下子字段：

- `unlocked` — 是否解锁 (true/false)
- `disabled` — 是否禁用
- `upgrades.mass` — 质量升级等级
- `upgrades.rate` — 速率升级等级
- `upgrades.efficiency` — 效率升级等级

食物源列表：`dust`, `sand`, `gravel`, `pebbles`, `metal-slugs`, `scrap-bundles`, `cargo-capsules`, `meteoroids`, `small-asteroids`, `metallic-asteroids`, `carbonaceous-asteroids`, `comets`, `moonlets`, `captured-moons`, `rocky-moons`, `icy-moons`, `dwarf-planets`, `mercury-class`, `mars-class`, `super-earths`, `ice-giants`, `stellar-winds`, `neutron-crust`, `primordial-bhs`

### 其他

| 字段 | 说明 |
|------|------|
| `discoveredScaleIds[]` | 已发现的尺度列表 |
| `unlockedFeedSourcesEver[]` | 曾解锁的食物源 |
| `unlockedPalettes[]` | 已解锁的调色板 |
| `selectedPalette` | 当前调色板 |
| `settings.audio.*` | 音量设置 |

## 技术原理

1. 游戏基于 **Electron + React + Three.js** 构建
2. 通过 `--remote-debugging-port=9222` 暴露 Chrome DevTools Protocol
3. 工具通过 WebSocket 连接，遍历 React Fiber 树找到游戏状态所在的 Hook
4. 通过调用 `dispatch(prevState => newState)` 派发状态修改 — 该 reducer 接受函数参数
5. React 使用修改后的状态重新渲染，游戏即时生效

## 常见问题

**"Cannot connect to game"**
- 确认游戏正在运行
- 确认启动时加了 `--remote-debugging-port=9222`
- 检查端口是否被占用：浏览器打开 `http://127.0.0.1:9222/json`

**"No game page found"**
- 游戏启动需要几秒初始化，稍等后重试
- 浏览器打开 `http://127.0.0.1:9222/json` 确认页面存在

**修改没有保存**
- 游戏每 ~10 秒自动存档，修改会自动持久化
- 如果游戏回滚了数值，尝试在存档周期前再次修改

**"state not found"**
- 游戏可能刚刚重置或坍缩
- 重新执行命令即可，工具每次都会重新发现状态

## 注意事项

- 游戏每 ~10 秒自动存档，修改会自动保存
- 部分字段（如 `settings.*`）可能有独立的持久化机制，不一定生效
- 游戏存档使用 HMAC 签名保护 — 本工具完全绕过存档加密，直接修改运行时内存

## 免责声明

仅供单人娱乐使用，后果自负。
