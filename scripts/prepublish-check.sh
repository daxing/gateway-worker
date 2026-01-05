#!/bin/bash

# NPM 发布前检查脚本

set -e

echo "🔍 Pre-publish checks"
echo "===================="
echo ""

FAILED=0

# 检查 1: Git 状态
echo "1. Checking git status..."
if [[ -n $(git status -s) ]]; then
    echo "   ❌ Git working directory is not clean"
    FAILED=1
else
    echo "   ✅ Git working directory is clean"
fi

# 检查 2: 依赖安装
echo ""
echo "2. Checking dependencies..."
if [ -d "node_modules" ]; then
    echo "   ✅ Dependencies installed"
else
    echo "   ❌ Dependencies not installed (run: pnpm install)"
    FAILED=1
fi

# 检查 3: TypeScript 编译
echo ""
echo "3. Checking TypeScript compilation..."
if pnpm build > /dev/null 2>&1; then
    echo "   ✅ TypeScript compiles successfully"
else
    echo "   ❌ TypeScript compilation failed"
    FAILED=1
fi

# 检查 4: 测试
echo ""
echo "4. Running tests..."
if pnpm test > /dev/null 2>&1; then
    echo "   ✅ All tests pass"
else
    echo "   ⚠️  Some tests failed (this is a warning, not blocking)"
fi

# 检查 5: 包版本一致性
echo ""
echo "5. Checking package versions..."
VERSIONS=$(find packages -name "package.json" ! -path "*/node_modules/*" -exec jq -r '.version' {} \; | sort -u | grep -v '^$')
VERSION_COUNT=$(echo "$VERSIONS" | wc -l)

if [ $VERSION_COUNT -eq 1 ]; then
    echo "   ✅ All packages have the same version: $VERSIONS"
else
    echo "   ❌ Packages have different versions:"
    for pkg in packages/*/package.json; do
        VERSION=$(jq -r '.version' "$pkg")
        echo "      $(basename $(dirname $pkg)): $VERSION"
    done
    FAILED=1
fi
    for pkg in packages/*/package.json; do
        VERSION=$(jq -r '.version' "$pkg")
        echo "      $(basename $(dirname $pkg)): $VERSION"
    done
    FAILED=1
fi

# 检查 6: README 文件
echo ""
echo "6. Checking README files..."
for pkg in packages/*/; do
    if [ -f "${pkg}README.md" ]; then
        echo "   ✅ $(basename $pkg) has README.md"
    else
        echo "   ⚠️  $(basename $pkg) missing README.md"
    fi
done

# 检查 7: package.json 必要字段
echo ""
echo "7. Checking package.json fields..."
for pkg in packages/*/package.json; do
    NAME=$(basename $(dirname $pkg))
    
    # 检查必要字段
    MISSING_FIELDS=()
    
    if ! jq -e '.name' "$pkg" > /dev/null; then
        MISSING_FIELDS+=("name")
    fi
    if ! jq -e '.version' "$pkg" > /dev/null; then
        MISSING_FIELDS+=("version")
    fi
    if ! jq -e '.description' "$pkg" > /dev/null; then
        MISSING_FIELDS+=("description")
    fi
    if ! jq -e '.license' "$pkg" > /dev/null; then
        MISSING_FIELDS+=("license")
    fi
    
    if [ ${#MISSING_FIELDS[@]} -eq 0 ]; then
        echo "   ✅ $NAME has all required fields"
    else
        echo "   ❌ $NAME missing: ${MISSING_FIELDS[*]}"
        FAILED=1
    fi
done

# 检查 8: Dist 目录
echo ""
echo "8. Checking dist directories..."
for pkg in packages/*/; do
    NAME=$(basename $pkg)
    if [ -d "${pkg}dist" ]; then
        echo "   ✅ $NAME has dist/ directory"
    else
        echo "   ❌ $NAME missing dist/ directory (run: pnpm build)"
        FAILED=1
    fi
done

echo ""
echo "===================="
if [ $FAILED -eq 0 ]; then
    echo "✅ All checks passed!"
    echo ""
    echo "Ready to publish! Run:"
    echo "  pnpm publish:packages"
    exit 0
else
    echo "❌ Some checks failed"
    echo ""
    echo "Please fix the issues above before publishing"
    exit 1
fi
