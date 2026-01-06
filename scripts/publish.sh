#!/bin/bash

# 发布脚本 - 自动发布所有包到 npm

set -e

echo "🚀 Gateway-Worker Framework - NPM Publishing Script"
echo "=================================================="
echo ""

# 检查是否登录 npm
if ! npm whoami &> /dev/null; then
    echo "❌ Error: You are not logged in to npm"
    echo "Please run: npm login"
    exit 1
fi

echo "✅ Logged in as: $(npm whoami)"
echo ""

# 检查工作目录是否干净
if [[ -n $(git status -s) ]]; then
    echo "❌ Error: Git working directory is not clean"
    echo "Please commit or stash your changes first"
    exit 1
fi

echo "✅ Git working directory is clean"
echo ""

# 获取版本号
CURRENT_VERSION=$(node -p "require('./package.json').version")
echo "Current version: $CURRENT_VERSION"
echo ""

# 询问新版本号
echo "Please enter the new version number:"
echo "  1) patch (bug fixes)"
echo "  2) minor (new features, backward compatible)"
echo "  3) major (breaking changes)"
echo "  4) custom version"
echo ""
read -p "Select option (1-4): " version_option

case $version_option in
    1)
        VERSION_TYPE="patch"
        ;;
    2)
        VERSION_TYPE="minor"
        ;;
    3)
        VERSION_TYPE="major"
        ;;
    4)
        read -p "Enter custom version: " NEW_VERSION
        ;;
    *)
        echo "❌ Invalid option"
        exit 1
        ;;
esac

# 更新版本号
if [ -z "$NEW_VERSION" ]; then
    NEW_VERSION=$(npm version $VERSION_TYPE --no-git-tag-version | sed 's/v//')
    echo "New version: $NEW_VERSION"
fi

# 更新所有包的版本号
echo ""
echo "📦 Updating package versions..."
echo ""

# 更新根 package.json
npm version $NEW_VERSION --no-git-tag-version --allow-same-version

# 更新各个包的版本
PACKAGES=("core" "state" "client" "gateway" "worker")
for pkg in "${PACKAGES[@]}"; do
    cd "packages/$pkg"
    npm version $NEW_VERSION --no-git-tag-version --allow-same-version
    echo "  ✅ Updated @roomkit/$pkg to $NEW_VERSION"
    cd ../..
done

echo ""
echo "🔨 Building all packages..."
echo ""

# 构建所有包
pnpm build

if [ $? -ne 0 ]; then
    echo "❌ Build failed"
    exit 1
fi

echo ""
echo "✅ Build successful"
echo ""

# 确认发布
echo "⚠️  You are about to publish the following packages to npm:"
echo ""
for pkg in "${PACKAGES[@]}"; do
    echo "  - @roomkit/$pkg@$NEW_VERSION"
done
echo ""
read -p "Continue with publishing? (yes/no): " confirm

if [ "$confirm" != "yes" ]; then
    echo "❌ Publishing cancelled"
    exit 1
fi

echo ""
echo "📤 Publishing packages to npm..."
echo ""

# 按顺序发布包（core 和 state 必须先发布）
declare -A PUBLISH_ORDER=(
    [1]="core"
    [2]="state"
    [3]="client"
    [4]="gateway"
    [5]="worker"
)

for order in $(echo ${!PUBLISH_ORDER[@]} | tr ' ' '\n' | sort -n); do
    pkg=${PUBLISH_ORDER[$order]}
    echo "Publishing @roomkit/$pkg..."
    
    cd "packages/$pkg"
    
    if npm publish --access public; then
        echo "  ✅ Published @roomkit/$pkg@$NEW_VERSION"
    else
        echo "  ❌ Failed to publish @roomkit/$pkg"
        exit 1
    fi
    
    cd ../..
    echo ""
done

echo ""
echo "🎉 All packages published successfully!"
echo ""

# 提交版本更新
echo "📝 Committing version changes..."
git add .
git commit -m "chore: release v$NEW_VERSION"

# 创建 Git tag
echo "🏷️  Creating git tag..."
git tag -a "v$NEW_VERSION" -m "Release v$NEW_VERSION"

echo ""
echo "✅ Version committed and tagged"
echo ""

# 推送到远程
read -p "Push to remote repository? (yes/no): " push_confirm

if [ "$push_confirm" == "yes" ]; then
    echo "Pushing to remote..."
    git push && git push --tags
    echo "✅ Pushed to remote"
fi

echo ""
echo "🎊 Release complete!"
echo ""
echo "Summary:"
echo "  - Version: $NEW_VERSION"
echo "  - Packages published: ${#PACKAGES[@]}"
echo "  - Git tag: v$NEW_VERSION"
echo ""
echo "Next steps:"
echo "  1. Check packages on npm: https://www.npmjs.com/org/gw"
echo "  2. Create GitHub release: https://github.com/daxing/gateway-worker/releases"
echo ""
