# CI/CD 配置完成总结

## ✅ 已完成的工作

### 1. GitHub Actions 工作流

#### CI 工作流 (`.github/workflows/ci.yml`)
- ✅ 自动运行测试（Node 18.x 和 20.x）
- ✅ 自动构建所有包
- ✅ 运行 linter
- ✅ 上传构建产物
- ✅ Redis 服务自动配置

触发条件：
- Push 到 main、v4、develop 分支
- Pull Request 到这些分支

#### 发布工作流 (`.github/workflows/publish.yml`)
- ✅ 自动发布到 NPM
- ✅ 按正确顺序发布包（core → state → client → gateway → worker）
- ✅ 自动创建 GitHub Release

触发条件：
- Push tag（如 `v1.0.0`）

### 2. NPM 包配置

所有包都已配置：

- ✅ `repository` - GitHub 仓库链接
- ✅ `bugs` - Issues 链接
- ✅ `homepage` - 项目主页
- ✅ `files` - 发布文件列表
- ✅ `publishConfig` - public 访问权限
- ✅ `.npmignore` - 排除不需要的文件
- ✅ `bin` - gateway 和 worker 的 CLI 入口

### 3. 发布脚本

#### 主发布脚本 (`scripts/publish.sh`)
功能：
- 交互式版本号选择（patch/minor/major/custom）
- 自动更新所有包的版本号
- 构建所有包
- 按顺序发布到 NPM
- 创建 git commit 和 tag
- 推送到远程仓库

使用：
```bash
pnpm publish:packages
```

#### 版本同步脚本 (`scripts/sync-versions.sh`)
功能：
- 快速同步所有包到指定版本

使用：
```bash
pnpm version:sync 1.0.0
```

#### 发布前检查脚本 (`scripts/prepublish-check.sh`)
检查项：
- Git 工作目录是否干净
- 依赖是否安装
- TypeScript 编译是否成功
- 测试是否通过
- 包版本号是否一致
- README 文件是否存在
- package.json 必要字段
- dist 目录是否存在

使用：
```bash
pnpm prepublish:check
```

### 4. 文档

- ✅ 完整的发布指南 (`docs/PUBLISHING.md`)
- ✅ 包含三种发布方式：
  1. 自动化脚本（推荐）
  2. 手动发布
  3. GitHub Actions

## 📦 包信息

| 包 | 当前版本 | 发布顺序 |
|---|---|---|
| @roomkit/core | 1.0.0 | 1 |
| @roomkit/state | 1.0.0 | 2 |
| @roomkit/client | 2.0.0 | 3 |
| @roomkit/gateway | 1.0.0 | 4 |
| @roomkit/worker | 1.0.0 | 5 |

## 🚀 发布流程

### 方式 1: 使用自动化脚本（推荐）

```bash
# 1. 检查是否准备好发布
pnpm prepublish:check

# 2. 运行发布脚本
pnpm publish:packages

# 3. 按提示操作
#    - 选择版本类型（patch/minor/major）
#    - 确认发布
#    - 选择是否推送到远程
```

### 方式 2: 使用 GitHub Actions

```bash
# 1. 创建 tag
git tag v1.0.0

# 2. 推送 tag
git push origin v1.0.0

# 3. GitHub Actions 自动发布
```

### 方式 3: 手动发布

```bash
# 1. 同步版本
pnpm version:sync 1.0.0

# 2. 构建
pnpm build

# 3. 手动发布每个包
cd packages/core && npm publish --access public
cd packages/state && npm publish --access public
cd packages/client && npm publish --access public
cd packages/gateway && npm publish --access public
cd packages/worker && npm publish --access public
```

## ⚙️ 配置要求

### 本地发布

1. **NPM 登录**
```bash
npm login
# 输入用户名、密码、邮箱
```

2. **Organization 权限**
- 创建 `@roomkit` organization 或使用自己的 scope
- 确保有发布权限

### GitHub Actions 发布

1. **配置 NPM Token**
   - 登录 npmjs.com
   - 生成 Access Token（Automation 类型）
   - 在 GitHub repository Settings → Secrets 中添加：
     - Name: `NPM_TOKEN`
     - Value: 你的 npm token

2. **GitHub Token**
   - 自动提供，无需配置

## 📋 发布检查清单

发布前确保：

- [ ] 所有包版本号一致
- [ ] 代码已提交，工作目录干净
- [ ] 所有测试通过
- [ ] 代码成功构建
- [ ] 每个包都有 README.md
- [ ] 已登录 NPM
- [ ] 有权限发布到 @roomkit organization

## 🔍 发布后验证

```bash
# 检查包是否成功发布
npm view @roomkit/core
npm view @roomkit/client
npm view @roomkit/gateway
npm view @roomkit/worker
npm view @roomkit/state

# 测试安装
mkdir test-install && cd test-install
npm init -y
npm install @roomkit/client @roomkit/core
node -e "console.log(require('@roomkit/core'))"
```

## 📝 NPM Scripts

```bash
# 构建所有包
pnpm build

# 运行测试
pnpm test

# 清理构建产物
pnpm clean

# 版本同步
pnpm version:sync <version>

# 发布前检查
pnpm prepublish:check

# 自动发布
pnpm publish:packages
```

## 🎯 下一步

### 首次发布准备

1. **更新仓库 URL**
   - 在所有 package.json 中将 `daxing` 替换为实际用户名

2. **创建 NPM Organization**
   - 访问 https://www.npmjs.com/
   - 创建 organization: `gw`
   - 或使用你自己的 scope

3. **配置 GitHub Secrets**
   - 添加 `NPM_TOKEN`

4. **首次发布**
```bash
# 检查
pnpm prepublish:check

# 发布
pnpm publish:packages
```

### 持续集成

每次提交都会自动：
- ✅ 运行测试
- ✅ 运行构建
- ✅ 检查代码质量

每次 tag push 都会自动：
- ✅ 发布到 NPM
- ✅ 创建 GitHub Release

## 🐛 故障排查

### 403 错误
```bash
# 检查登录状态
npm whoami

# 检查权限
npm access ls-collaborators @roomkit/core
```

### 版本冲突
```bash
# 同步版本
pnpm version:sync 1.0.0
```

### 构建失败
```bash
# 清理并重新构建
pnpm clean
pnpm build
```

## 📚 相关文档

- [发布指南](./PUBLISHING.md) - 详细的发布流程
- [README.md](../README.md) - 项目介绍
- [GitHub Actions 文档](https://docs.github.com/en/actions)
- [NPM 发布文档](https://docs.npmjs.com/cli/v8/commands/npm-publish)

## 🎉 完成！

所有 CI/CD 配置已完成，框架已准备好发布到 NPM！
