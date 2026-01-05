# 发布到 NPM 指南

## 准备工作

### 1. 配置 NPM 账号

```bash
# 登录 NPM
npm login

# 验证登录状态
npm whoami
```

### 2. 配置 NPM Organization

如果你想使用 `@roomkit` scope，需要：

1. 在 npmjs.com 创建一个 organization (名称: `gw`)
2. 或者修改所有 package.json 中的包名，改为你自己的 scope

```bash
# 将 @roomkit 替换为你的 organization
# 例如: @yourname/core, @yourname/client 等
```

## 发布流程

### 方式 1: 使用自动化脚本（推荐）

```bash
# 1. 发布前检查
pnpm run prepublish:check

# 2. 运行发布脚本
pnpm run publish:packages

# 脚本会：
# - 提示选择版本类型（patch/minor/major）
# - 自动更新所有包的版本号
# - 构建所有包
# - 按顺序发布到 NPM
# - 创建 git tag
# - 推送到远程仓库
```

### 方式 2: 手动发布

```bash
# 1. 更新版本号
./scripts/sync-versions.sh 1.0.0

# 2. 构建所有包
pnpm build

# 3. 按顺序手动发布
cd packages/core && npm publish --access public
cd packages/state && npm publish --access public
cd packages/client && npm publish --access public
cd packages/gateway && npm publish --access public
cd packages/worker && npm publish --access public

# 4. 创建 git tag
git add .
git commit -m "chore: release v1.0.0"
git tag -a v1.0.0 -m "Release v1.0.0"
git push && git push --tags
```

### 方式 3: 使用 GitHub Actions

```bash
# 1. 配置 NPM Token
# 在 GitHub repository settings 中添加 secret: NPM_TOKEN

# 2. 创建并推送 tag
git tag v1.0.0
git push origin v1.0.0

# 3. GitHub Actions 会自动：
# - 运行测试
# - 构建所有包
# - 发布到 NPM
# - 创建 GitHub Release
```

## 发布检查清单

在发布前，确保：

- [ ] 所有包版本号一致
- [ ] 代码已提交且工作目录干净
- [ ] 所有测试通过 (`pnpm test`)
- [ ] 代码成功构建 (`pnpm build`)
- [ ] 每个包都有 README.md
- [ ] package.json 包含必要的元数据
- [ ] 已登录 NPM (`npm whoami`)
- [ ] 有权限发布到 @roomkit organization

## 版本号规则

遵循 [Semantic Versioning](https://semver.org/)：

- **Patch (1.0.X)**: Bug 修复，向后兼容
- **Minor (1.X.0)**: 新功能，向后兼容
- **Major (X.0.0)**: 破坏性更改，不向后兼容

示例：
```
1.0.0 -> 1.0.1  # Bug 修复
1.0.1 -> 1.1.0  # 新功能
1.1.0 -> 2.0.0  # 破坏性更改
```

## 包发布顺序

**重要**：必须按以下顺序发布，因为存在依赖关系：

1. `@roomkit/core` - 核心库，无依赖
2. `@roomkit/state` - 状态管理，无依赖
3. `@roomkit/client` - 客户端 SDK，依赖 core
4. `@roomkit/gateway` - Gateway 服务，依赖 core
5. `@roomkit/worker` - Worker 服务，依赖 core 和 state

## NPM Scripts

```bash
# 版本同步
pnpm version:sync <version>

# 发布前检查
pnpm prepublish:check

# 自动发布
pnpm publish:packages
```

## 发布后验证

```bash
# 检查包是否成功发布
npm view @roomkit/core
npm view @roomkit/client
npm view @roomkit/gateway
npm view @roomkit/worker
npm view @roomkit/state

# 测试安装
mkdir test-install
cd test-install
npm init -y
npm install @roomkit/client @roomkit/core
```

## 常见问题

### 1. 403 错误 - 无权限

```bash
# 确保已登录
npm whoami

# 确保是 organization 成员
npm access ls-collaborators @roomkit/core
```

### 2. 包名已被占用

修改所有 package.json 中的包名：
```json
{
  "name": "@your-scope/core"
}
```

### 3. 版本号冲突

```bash
# 确保所有包版本一致
./scripts/sync-versions.sh 1.0.0
```

### 4. Git tag 冲突

```bash
# 删除本地 tag
git tag -d v1.0.0

# 删除远程 tag
git push origin :refs/tags/v1.0.0
```

## 紧急回滚

如果发布后发现重大问题：

```bash
# 1. 撤销 NPM 发布（24小时内）
npm unpublish @roomkit/core@1.0.0

# 2. 或者发布修复版本
pnpm version:sync 1.0.1
pnpm publish:packages
```

## 联系与支持

- GitHub Issues: https://github.com/daxing/gateway-worker/issues
- NPM Organization: https://www.npmjs.com/org/gw
