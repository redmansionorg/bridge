#!/bin/bash
# reset-relayer.sh
# 重置 Relayer 数据库 - 当合约重新部署后使用

set -e

echo "================================================"
echo "   Relayer 数据库重置脚本"
echo "================================================"
echo ""
echo "⚠️  警告: 此脚本将清除所有已处理的 nonce 记录"
echo ""

# 检查是否有 broadcast 文件
BROADCAST_FILE="/home/ubuntu/workshop/contracts/broadcast/DeployTestnet.s.sol/421614/run-latest.json"
if [ -f "$BROADCAST_FILE" ]; then
  DEPLOY_BLOCK=$(cat "$BROADCAST_FILE" | jq -r '.receipts[0].blockNumber')
  if [ "$DEPLOY_BLOCK" != "null" ] && [ -n "$DEPLOY_BLOCK" ]; then
    # 转换十六进制到十进制
    DEPLOY_BLOCK_DEC=$((16#${DEPLOY_BLOCK#0x}))
    echo "检测到最新部署区块: $DEPLOY_BLOCK_DEC"
  else
    echo "⚠️  无法从 broadcast 文件获取区块号"
    read -p "请手动输入新合约的部署区块号: " DEPLOY_BLOCK_DEC
  fi
else
  echo "⚠️  未找到 broadcast 文件"
  read -p "请手动输入新合约的部署区块号: " DEPLOY_BLOCK_DEC
fi

echo ""
read -p "确认要重置 Relayer 数据库吗? (y/N): " CONFIRM
if [ "$CONFIRM" != "y" ] && [ "$CONFIRM" != "Y" ]; then
  echo "操作已取消"
  exit 0
fi

echo ""
echo "=== 重置数据库 ==="

# 执行数据库重置
sudo docker exec relayer-db-1 psql -U relayer -d rmc_relayer -c "
  -- 显示当前状态
  SELECT 'ProcessedNonce 记录数:' AS info, COUNT(*) AS count FROM \"ProcessedNonce\";

  -- 清除 ProcessedNonce
  DELETE FROM \"ProcessedNonce\" WHERE chain = 'arbitrum';
  DELETE FROM \"ProcessedNonce\" WHERE chain = 'rmc';

  -- 更新 SyncState
  UPDATE \"SyncState\" SET \"lastProcessedBlock\" = $DEPLOY_BLOCK_DEC WHERE chain = 'arbitrum';

  -- 显示更新后状态
  SELECT 'SyncState 已更新:' AS info, chain, \"lastProcessedBlock\" FROM \"SyncState\";
"

echo ""
echo "=== 重启 Relayer 服务 ==="
cd /home/ubuntu/workshop/relayer
sudo docker-compose restart relayer

echo ""
echo "=== 完成 ==="
echo ""
echo "请等待几秒后检查 Relayer 日志:"
echo "  cd /home/ubuntu/workshop/relayer && sudo docker-compose logs -f relayer"
echo ""
echo "或检查健康状态:"
echo "  curl http://localhost:3031/health | jq"
