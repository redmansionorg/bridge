#!/bin/bash
# verify-deployment.sh
# 部署后验证脚本 - 检查所有权限配置是否正确

set -e

# 加载环境变量
if [ -f /home/ubuntu/workshop/contracts/.env ]; then
  source /home/ubuntu/workshop/contracts/.env
fi

# RPC URLs
ARB_RPC="https://arb-sepolia.g.alchemy.com/v2/3IeBqh_MFLmKNBQDZYgW-"
RMC_RPC="https://redmansion.io/srpc"

# 合约地址 (如果环境变量未设置，使用默认值)
VAULT=${ARB_USDC_VAULT_ADDRESS:-"0x759d1071de023e631c2f5f48a01bda6d8147d488"}
CROWD_DEPOSIT=${CROWD_DEPOSIT_ADDRESS:-"0x347218cc6abaebe9b40822625435414aec89630b"}
INVESTOR_VESTING=${A_ROUND_VESTING_ADDRESS:-"0x1422Dd5Ba94f1104eae994577eAb60bd60079861"}
USDR=${USDR_ADDRESS:-"0x883a580e1871238f30ff9eaffa4b5715cc1e5743"}
RELAYER=${RELAYER_ADDRESS:-"0xfd102f8e2febd8ccc82cbb69e672942e0a97a301"}

echo "================================================"
echo "   RMC 部署验证脚本"
echo "================================================"
echo ""
echo "合约地址:"
echo "  Vault:          $VAULT"
echo "  CrowdDeposit:   $CROWD_DEPOSIT"
echo "  InvestorVesting: $INVESTOR_VESTING"
echo "  USDR:           $USDR"
echo "  Relayer:        $RELAYER"
echo ""
echo "================================================"

ERRORS=0

# 1. 检查 CrowdDeposit 的 InvestorVesting 配置
echo ""
echo "1. 检查 CrowdDeposit 的 InvestorVesting 配置..."
VESTING=$(~/.foundry/bin/cast call $CROWD_DEPOSIT "investorVesting()(address)" --rpc-url $ARB_RPC 2>/dev/null || echo "error")
if [ "$VESTING" = "error" ]; then
  echo "   ❌ 调用失败 - 请检查合约地址"
  ERRORS=$((ERRORS + 1))
elif [ "${VESTING,,}" = "${INVESTOR_VESTING,,}" ]; then
  echo "   ✅ investorVesting 配置正确"
else
  echo "   ❌ investorVesting 配置错误!"
  echo "      当前: $VESTING"
  echo "      期望: $INVESTOR_VESTING"
  ERRORS=$((ERRORS + 1))
fi

# 2. 检查 InvestorVesting 的 Allocator 配置
echo ""
echo "2. 检查 InvestorVesting 的 Allocator 配置..."
ALLOCATOR=$(~/.foundry/bin/cast call $INVESTOR_VESTING "allocator()(address)" --rpc-url $ARB_RPC 2>/dev/null || echo "error")
if [ "$ALLOCATOR" = "error" ]; then
  echo "   ❌ 调用失败 - 请检查合约地址"
  ERRORS=$((ERRORS + 1))
elif [ "${ALLOCATOR,,}" = "${CROWD_DEPOSIT,,}" ]; then
  echo "   ✅ allocator 配置正确"
else
  echo "   ❌ allocator 配置错误!"
  echo "      当前: $ALLOCATOR"
  echo "      期望: $CROWD_DEPOSIT"
  echo ""
  echo "   修复命令:"
  echo "   ~/.foundry/bin/cast send $INVESTOR_VESTING \"setAllocator(address)\" $CROWD_DEPOSIT --private-key \$PRIVATE_KEY --rpc-url $ARB_RPC"
  ERRORS=$((ERRORS + 1))
fi

# 3. 检查 Vault 的 Relayer 权限
echo ""
echo "3. 检查 Vault 的 Relayer 权限..."
RELAYER_ROLE=$(~/.foundry/bin/cast keccak "RELAYER_ROLE")
HAS_ROLE=$(~/.foundry/bin/cast call $VAULT "hasRole(bytes32,address)(bool)" $RELAYER_ROLE $RELAYER --rpc-url $ARB_RPC 2>/dev/null || echo "error")
if [ "$HAS_ROLE" = "error" ]; then
  echo "   ❌ 调用失败 - 请检查合约地址"
  ERRORS=$((ERRORS + 1))
elif [ "$HAS_ROLE" = "true" ]; then
  echo "   ✅ Relayer 有 RELAYER_ROLE 权限"
else
  echo "   ❌ Relayer 缺少 RELAYER_ROLE 权限!"
  echo ""
  echo "   修复命令:"
  echo "   ~/.foundry/bin/cast send $VAULT \"addRelayer(address)\" $RELAYER --private-key \$PRIVATE_KEY --rpc-url $ARB_RPC"
  ERRORS=$((ERRORS + 1))
fi

# 4. 检查 USDR 的 Relayer 权限 (RMC Chain)
echo ""
echo "4. 检查 USDR 的 Relayer 权限 (RMC Chain)..."
HAS_ROLE_RMC=$(~/.foundry/bin/cast call $USDR "hasRole(bytes32,address)(bool)" $RELAYER_ROLE $RELAYER --rpc-url $RMC_RPC 2>/dev/null || echo "error")
if [ "$HAS_ROLE_RMC" = "error" ]; then
  echo "   ❌ 调用失败 - 请检查合约地址或 RPC"
  ERRORS=$((ERRORS + 1))
elif [ "$HAS_ROLE_RMC" = "true" ]; then
  echo "   ✅ Relayer 有 RELAYER_ROLE 权限"
else
  echo "   ❌ Relayer 缺少 RELAYER_ROLE 权限!"
  echo ""
  echo "   修复命令:"
  echo "   ~/.foundry/bin/cast send $USDR \"addRelayer(address)\" $RELAYER --private-key \$PRIVATE_KEY --rpc-url $RMC_RPC --legacy"
  ERRORS=$((ERRORS + 1))
fi

# 5. 检查 ICO 轮次状态
echo ""
echo "5. 检查 ICO 轮次状态..."
CURRENT_ROUND=$(~/.foundry/bin/cast call $CROWD_DEPOSIT "currentRound()(uint8)" --rpc-url $ARB_RPC 2>/dev/null || echo "error")
if [ "$CURRENT_ROUND" = "error" ]; then
  echo "   ❌ 调用失败"
  ERRORS=$((ERRORS + 1))
else
  case $CURRENT_ROUND in
    0) echo "   ⚪ 当前轮次: None (未开始)" ;;
    1) echo "   ✅ 当前轮次: A Round (进行中)" ;;
    2) echo "   🟡 当前轮次: B Round" ;;
    *) echo "   ❓ 未知轮次: $CURRENT_ROUND" ;;
  esac
fi

# 6. 检查 Relayer 服务状态
echo ""
echo "6. 检查 Relayer 服务状态..."
HEALTH=$(curl -s http://localhost:3031/health 2>/dev/null | jq -r '.status' 2>/dev/null || echo "error")
if [ "$HEALTH" = "error" ] || [ -z "$HEALTH" ] || [ "$HEALTH" = "null" ]; then
  echo "   ❌ Relayer 服务无法访问"
  echo ""
  echo "   请检查 Relayer 是否运行:"
  echo "   cd /home/ubuntu/workshop/relayer && sudo docker-compose ps"
  ERRORS=$((ERRORS + 1))
elif [ "$HEALTH" = "healthy" ]; then
  echo "   ✅ Relayer 服务健康"
else
  echo "   ❌ Relayer 服务不健康: $HEALTH"
  ERRORS=$((ERRORS + 1))
fi

# 7. 检查 Relayer 监听的合约地址
echo ""
echo "7. 检查 Relayer 配置..."
if [ -f /home/ubuntu/workshop/relayer/.env ]; then
  RELAYER_VAULT=$(grep "ARB_USDC_VAULT_ADDRESS" /home/ubuntu/workshop/relayer/.env | cut -d'=' -f2 | tr -d '"')
  RELAYER_USDR=$(grep "USDR_ADDRESS" /home/ubuntu/workshop/relayer/.env | cut -d'=' -f2 | tr -d '"')

  if [ "${RELAYER_VAULT,,}" = "${VAULT,,}" ]; then
    echo "   ✅ Vault 地址配置正确"
  else
    echo "   ❌ Vault 地址不匹配!"
    echo "      Relayer: $RELAYER_VAULT"
    echo "      期望:    $VAULT"
    ERRORS=$((ERRORS + 1))
  fi

  if [ "${RELAYER_USDR,,}" = "${USDR,,}" ]; then
    echo "   ✅ USDR 地址配置正确"
  else
    echo "   ❌ USDR 地址不匹配!"
    echo "      Relayer: $RELAYER_USDR"
    echo "      期望:    $USDR"
    ERRORS=$((ERRORS + 1))
  fi
else
  echo "   ⚠️  无法读取 Relayer 配置文件"
fi

# 汇总
echo ""
echo "================================================"
if [ $ERRORS -eq 0 ]; then
  echo "   ✅ 所有检查通过!"
else
  echo "   ❌ 发现 $ERRORS 个问题需要修复"
fi
echo "================================================"

exit $ERRORS
