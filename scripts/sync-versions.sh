#!/bin/bash

# 版本同步脚本 - 确保所有包版本一致

set -e

if [ -z "$1" ]; then
    echo "Usage: ./sync-versions.sh <version>"
    echo "Example: ./sync-versions.sh 1.0.0"
    exit 1
fi

NEW_VERSION=$1

echo "🔄 Syncing all packages to version $NEW_VERSION"
echo ""

# 更新根 package.json
echo "Updating root package.json..."
npm version $NEW_VERSION --no-git-tag-version --allow-same-version

# 更新各个包
PACKAGES=("core" "state" "client" "gateway" "worker")
for pkg in "${PACKAGES[@]}"; do
    echo "Updating @roomkit/$pkg..."
    cd "packages/$pkg"
    npm version $NEW_VERSION --no-git-tag-version --allow-same-version
    cd ../..
done

echo ""
echo "✅ All packages synced to version $NEW_VERSION"
