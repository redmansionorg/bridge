# RMC 前端架构设计

## 1. 技术栈选择

### 1.1 核心框架

| 技术 | 版本 | 用途 |
|------|------|------|
| **Next.js** | 14.x (App Router) | React 框架，SSR/SSG |
| **React** | 18.x | UI 库 |
| **TypeScript** | 5.x | 类型安全 |

### 1.2 Web3 相关

| 技术 | 版本 | 用途 |
|------|------|------|
| **wagmi** | 2.x | React Hooks for Ethereum |
| **viem** | 2.x | 底层 Ethereum 交互 |
| **RainbowKit** | 2.x | 钱包连接 UI |
| **@tanstack/react-query** | 5.x | 数据请求和缓存 |

### 1.3 UI 相关

| 技术 | 用途 |
|------|------|
| **Tailwind CSS** | 原子化 CSS |
| **shadcn/ui** | UI 组件库 (基于 Radix) |
| **Lucide React** | 图标库 |
| **Recharts** | 图表库 |
| **Framer Motion** | 动画库 |

### 1.4 国际化

| 技术 | 用途 |
|------|------|
| **next-intl** | Next.js 国际化方案 |

### 1.5 开发工具

| 技术 | 用途 |
|------|------|
| **ESLint** | 代码检查 |
| **Prettier** | 代码格式化 |
| **Husky** | Git Hooks |

---

## 2. 项目结构

```
rmc-dapp/
├── public/
│   ├── images/
│   │   ├── logo.svg
│   │   ├── chains/
│   │   │   ├── arbitrum.svg
│   │   │   └── rmc.svg
│   │   └── tokens/
│   │       ├── usdc.svg
│   │       ├── usdr.svg
│   │       └── rmh.svg
│   └── favicon.ico
│
├── src/
│   ├── app/                          # Next.js App Router
│   │   ├── [locale]/                 # 国际化路由
│   │   │   ├── layout.tsx            # 根布局
│   │   │   ├── page.tsx              # Dashboard 首页
│   │   │   ├── bridge/
│   │   │   │   └── page.tsx          # 跨链桥页面
│   │   │   ├── ico/
│   │   │   │   └── page.tsx          # ICO 融资页面
│   │   │   ├── treasury/
│   │   │   │   └── page.tsx          # 金库页面
│   │   │   ├── rmh/
│   │   │   │   └── page.tsx          # RMH 代币页面
│   │   │   ├── dao/
│   │   │   │   ├── page.tsx          # 提案列表页
│   │   │   │   └── [id]/
│   │   │   │       └── page.tsx      # 提案详情页
│   │   │   └── not-found.tsx
│   │   │
│   │   ├── api/                      # API Routes (如需要)
│   │   │   └── relayer/
│   │   │       └── status/
│   │   │           └── route.ts
│   │   │
│   │   └── globals.css
│   │
│   ├── components/
│   │   ├── ui/                       # shadcn/ui 基础组件
│   │   │   ├── button.tsx
│   │   │   ├── card.tsx
│   │   │   ├── dialog.tsx
│   │   │   ├── dropdown-menu.tsx
│   │   │   ├── input.tsx
│   │   │   ├── progress.tsx
│   │   │   ├── select.tsx
│   │   │   ├── skeleton.tsx
│   │   │   ├── table.tsx
│   │   │   ├── tabs.tsx
│   │   │   ├── toast.tsx
│   │   │   └── tooltip.tsx
│   │   │
│   │   ├── layout/                   # 布局组件
│   │   │   ├── Header.tsx
│   │   │   ├── Footer.tsx
│   │   │   ├── Sidebar.tsx           # 移动端侧边栏
│   │   │   ├── NavLinks.tsx
│   │   │   └── WalletButton.tsx
│   │   │
│   │   ├── common/                   # 通用业务组件
│   │   │   ├── ChainSelector.tsx     # 链选择器
│   │   │   ├── TokenAmount.tsx       # 代币金额显示
│   │   │   ├── TokenInput.tsx        # 代币输入框
│   │   │   ├── AddressDisplay.tsx    # 地址显示 (缩略+复制)
│   │   │   ├── TxHashLink.tsx        # 交易哈希链接
│   │   │   ├── StatusBadge.tsx       # 状态徽章
│   │   │   ├── ProgressBar.tsx       # 进度条
│   │   │   ├── CountdownTimer.tsx    # 倒计时
│   │   │   ├── DataTable.tsx         # 数据表格 (响应式)
│   │   │   ├── EmptyState.tsx        # 空状态
│   │   │   ├── LoadingState.tsx      # 加载状态
│   │   │   └── ErrorState.tsx        # 错误状态
│   │   │
│   │   ├── dashboard/                # Dashboard 模块组件
│   │   │   ├── GlobalStats.tsx       # 生态概览
│   │   │   ├── MyAssets.tsx          # 我的资产
│   │   │   ├── RecentActivity.tsx    # 最近活动
│   │   │   └── QuickActions.tsx      # 快捷操作
│   │   │
│   │   ├── bridge/                   # Bridge 模块组件
│   │   │   ├── BridgeForm.tsx        # 跨链表单
│   │   │   ├── BridgeStats.tsx       # 跨链统计
│   │   │   ├── BalanceDisplay.tsx    # 双链余额显示
│   │   │   ├── BridgeHistory.tsx     # 跨链历史
│   │   │   └── BridgeStatusCard.tsx  # 单条记录状态
│   │   │
│   │   ├── ico/                      # ICO 模块组件
│   │   │   ├── RoundStatus.tsx       # 融资轮次状态
│   │   │   ├── InvestForm.tsx        # 投资表单
│   │   │   ├── InvestmentPreview.tsx # 投资预览
│   │   │   ├── MyInvestment.tsx      # 我的投资
│   │   │   └── InvestmentHistory.tsx # 融资记录
│   │   │
│   │   ├── treasury/                 # Treasury 模块组件
│   │   │   ├── TreasuryOverview.tsx  # 资金概览
│   │   │   ├── IncomeList.tsx        # 入金记录
│   │   │   └── ExpenseList.tsx       # 支出记录
│   │   │
│   │   ├── rmh/                      # RMH 模块组件
│   │   │   ├── TokenOverview.tsx     # 代币概览
│   │   │   ├── AllocationChart.tsx   # 分配图表
│   │   │   ├── VestingStatus.tsx     # 释放状态
│   │   │   ├── MyHoldings.tsx        # 我的持仓
│   │   │   ├── ClaimButton.tsx       # 领取按钮
│   │   │   ├── DelegateForm.tsx      # 委托表单
│   │   │   └── HolderLeaderboard.tsx # 持有排行
│   │   │
│   │   └── dao/                      # DAO 模块组件
│   │       ├── ProposalList.tsx      # 提案列表
│   │       ├── ProposalCard.tsx      # 提案卡片
│   │       ├── ProposalDetail.tsx    # 提案详情
│   │       ├── VotingPanel.tsx       # 投票面板
│   │       ├── VoteResults.tsx       # 投票结果
│   │       └── MyVotes.tsx           # 我的投票
│   │
│   ├── hooks/                        # 自定义 Hooks
│   │   ├── web3/                     # Web3 相关
│   │   │   ├── useChainId.ts
│   │   │   ├── useConnectedAccount.ts
│   │   │   ├── useTokenBalance.ts
│   │   │   ├── useTokenApproval.ts
│   │   │   └── useContractWrite.ts
│   │   │
│   │   ├── contracts/                # 合约交互 Hooks
│   │   │   ├── useArbUsdcVault.ts    # Vault 合约
│   │   │   ├── useCrowdDeposit.ts    # ICO 合约
│   │   │   ├── useRMH.ts             # RMH 合约
│   │   │   └── useVesting.ts         # Vesting 合约
│   │   │
│   │   ├── queries/                  # 数据查询 Hooks
│   │   │   ├── useBridgeHistory.ts   # 跨链历史
│   │   │   ├── useInvestments.ts     # 投资记录
│   │   │   ├── useRMHHolders.ts      # 持有者列表
│   │   │   ├── useProposals.ts       # 提案列表
│   │   │   └── useTreasuryTxs.ts     # Treasury 交易
│   │   │
│   │   └── common/                   # 通用 Hooks
│   │       ├── useMediaQuery.ts      # 响应式
│   │       ├── useCopyToClipboard.ts
│   │       └── useDebounce.ts
│   │
│   ├── lib/                          # 工具库
│   │   ├── wagmi/
│   │   │   ├── config.ts             # wagmi 配置
│   │   │   └── chains.ts             # 链配置
│   │   │
│   │   ├── graphql/
│   │   │   ├── client.ts             # GraphQL 客户端
│   │   │   ├── queries/
│   │   │   │   ├── bridge.ts         # 跨链查询
│   │   │   │   ├── ico.ts            # ICO 查询
│   │   │   │   └── rmh.ts            # RMH 查询
│   │   │   └── types.ts              # GraphQL 类型
│   │   │
│   │   ├── api/
│   │   │   ├── relayer.ts            # Relayer API
│   │   │   ├── safe.ts               # Safe API
│   │   │   └── snapshot.ts           # Snapshot API
│   │   │
│   │   ├── utils/
│   │   │   ├── format.ts             # 格式化工具
│   │   │   ├── numbers.ts            # 数字处理
│   │   │   ├── address.ts            # 地址处理
│   │   │   └── time.ts               # 时间处理
│   │   │
│   │   └── constants/
│   │       ├── contracts.ts          # 合约地址
│   │       ├── tokens.ts             # 代币信息
│   │       └── chains.ts             # 链信息
│   │
│   ├── types/                        # TypeScript 类型
│   │   ├── contracts.ts              # 合约相关类型
│   │   ├── bridge.ts                 # 跨链相关类型
│   │   ├── ico.ts                    # ICO 相关类型
│   │   ├── rmh.ts                    # RMH 相关类型
│   │   └── dao.ts                    # DAO 相关类型
│   │
│   ├── stores/                       # 状态管理 (如需要)
│   │   └── ui.ts                     # UI 状态 (侧边栏等)
│   │
│   ├── i18n/                         # 国际化
│   │   ├── config.ts
│   │   ├── request.ts
│   │   └── routing.ts
│   │
│   └── middleware.ts                 # Next.js 中间件
│
├── messages/                         # 翻译文件
│   ├── en.json
│   └── zh.json
│
├── contracts/                        # 合约 ABI (从合约项目同步)
│   ├── ArbUsdcVault.json
│   ├── CrowdDeposit.json
│   ├── RMH.json
│   ├── RMHInvestorVesting.json
│   └── RMHTeamVesting.json
│
├── .env.example                      # 环境变量示例
├── .env.local                        # 本地环境变量
├── next.config.js
├── tailwind.config.ts
├── tsconfig.json
├── package.json
└── README.md
```

---

## 3. 核心组件设计

### 3.1 布局组件

#### Header.tsx

```tsx
// src/components/layout/Header.tsx

interface HeaderProps {
  locale: string;
}

export function Header({ locale }: HeaderProps) {
  return (
    <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
      <div className="container flex h-16 items-center justify-between">
        {/* Logo */}
        <Logo />

        {/* 桌面端导航 */}
        <nav className="hidden md:flex items-center space-x-6">
          <NavLinks />
        </nav>

        {/* 右侧操作区 */}
        <div className="flex items-center space-x-4">
          {/* 语言切换 */}
          <LanguageSelector locale={locale} />

          {/* 钱包连接 */}
          <WalletButton />

          {/* 移动端菜单按钮 */}
          <MobileMenuButton className="md:hidden" />
        </div>
      </div>
    </header>
  );
}
```

#### 导航结构

```tsx
// 导航菜单配置
const navItems = [
  { href: '/', label: 'dashboard', icon: LayoutDashboard },
  { href: '/bridge', label: 'bridge', icon: ArrowLeftRight },
  { href: '/ico', label: 'ico', icon: Coins },
  { href: '/treasury', label: 'treasury', icon: Landmark },
  { href: '/rmh', label: 'rmh', icon: CircleDollarSign },
  { href: '/dao', label: 'dao', icon: Vote },
];
```

### 3.2 通用组件示例

#### TokenInput.tsx

```tsx
// src/components/common/TokenInput.tsx

interface TokenInputProps {
  value: string;
  onChange: (value: string) => void;
  token: {
    symbol: string;
    icon: string;
    decimals: number;
  };
  balance?: bigint;
  disabled?: boolean;
  error?: string;
}

export function TokenInput({
  value,
  onChange,
  token,
  balance,
  disabled,
  error,
}: TokenInputProps) {
  const formattedBalance = balance
    ? formatUnits(balance, token.decimals)
    : '0';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>{t('amount')}</Label>
        <span className="text-sm text-muted-foreground">
          {t('balance')}: {formattedBalance} {token.symbol}
        </span>
      </div>

      <div className="relative">
        <Input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className={cn(
            "pr-24",
            error && "border-destructive"
          )}
          placeholder="0.00"
        />

        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onChange(formattedBalance)}
          >
            MAX
          </Button>
          <div className="flex items-center gap-1">
            <Image src={token.icon} alt="" width={20} height={20} />
            <span className="font-medium">{token.symbol}</span>
          </div>
        </div>
      </div>

      {error && (
        <p className="text-sm text-destructive">{error}</p>
      )}
    </div>
  );
}
```

#### AddressDisplay.tsx

```tsx
// src/components/common/AddressDisplay.tsx

interface AddressDisplayProps {
  address: string;
  showFull?: boolean;
  copyable?: boolean;
  explorerLink?: string;
}

export function AddressDisplay({
  address,
  showFull = false,
  copyable = true,
  explorerLink,
}: AddressDisplayProps) {
  const { copied, copy } = useCopyToClipboard();

  const displayAddress = showFull
    ? address
    : `${address.slice(0, 6)}...${address.slice(-4)}`;

  return (
    <div className="inline-flex items-center gap-1">
      <code className="font-mono text-sm">{displayAddress}</code>

      {copyable && (
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={() => copy(address)}
        >
          {copied ? (
            <Check className="h-3 w-3 text-green-500" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
        </Button>
      )}

      {explorerLink && (
        <a
          href={explorerLink}
          target="_blank"
          rel="noopener noreferrer"
          className="text-muted-foreground hover:text-primary"
        >
          <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
  );
}
```

### 3.3 业务组件示例

#### BridgeForm.tsx

```tsx
// src/components/bridge/BridgeForm.tsx

export function BridgeForm() {
  const t = useTranslations('bridge');
  const { address } = useAccount();

  // 状态
  const [amount, setAmount] = useState('');
  const [direction, setDirection] = useState<'deposit' | 'withdraw'>('deposit');

  // 余额查询
  const { data: usdcBalance } = useTokenBalance({
    token: USDC_ADDRESS,
    chainId: arbitrum.id,
  });

  const { data: usdrBalance } = useTokenBalance({
    token: USDR_ADDRESS,
    chainId: RMC_CHAIN_ID,
  });

  // 合约交互
  const { deposit, isLoading: isDepositing } = useArbUsdcVault();

  // 表单验证
  const validation = useMemo(() => {
    if (!amount) return { valid: false, error: null };
    const amountBn = parseUnits(amount, 6);
    const balance = direction === 'deposit' ? usdcBalance : usdrBalance;
    if (amountBn > (balance ?? 0n)) {
      return { valid: false, error: t('errors.insufficientBalance') };
    }
    return { valid: true, error: null };
  }, [amount, direction, usdcBalance, usdrBalance]);

  const handleSubmit = async () => {
    if (!validation.valid) return;
    await deposit(parseUnits(amount, 6));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* 方向选择 */}
        <Tabs value={direction} onValueChange={setDirection}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="deposit">
              {t('deposit')} (Arb → RMC)
            </TabsTrigger>
            <TabsTrigger value="withdraw">
              {t('withdraw')} (RMC → Arb)
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {/* 金额输入 */}
        <TokenInput
          value={amount}
          onChange={setAmount}
          token={direction === 'deposit' ? USDC_TOKEN : USDR_TOKEN}
          balance={direction === 'deposit' ? usdcBalance : usdrBalance}
          error={validation.error}
        />

        {/* 预览 */}
        <div className="rounded-lg bg-muted p-4 space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">{t('youWillReceive')}</span>
            <span className="font-medium">
              {amount || '0'} {direction === 'deposit' ? 'USDR' : 'USDC'}
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">{t('estimatedTime')}</span>
            <span>~5 {t('minutes')}</span>
          </div>
        </div>

        {/* 提交按钮 */}
        <Button
          className="w-full"
          size="lg"
          disabled={!validation.valid || isDepositing}
          onClick={handleSubmit}
        >
          {isDepositing ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {t('processing')}
            </>
          ) : (
            t('confirm')
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
```

---

## 4. Hooks 设计

### 4.1 合约交互 Hooks

```tsx
// src/hooks/contracts/useArbUsdcVault.ts

import { useWriteContract, useWaitForTransactionReceipt } from 'wagmi';
import { parseUnits } from 'viem';
import ArbUsdcVaultABI from '@/contracts/ArbUsdcVault.json';

export function useArbUsdcVault() {
  const { writeContractAsync, data: hash, isPending } = useWriteContract();

  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({
    hash,
  });

  const deposit = async (amount: bigint) => {
    return writeContractAsync({
      address: ARB_USDC_VAULT_ADDRESS,
      abi: ArbUsdcVaultABI,
      functionName: 'deposit',
      args: [amount],
    });
  };

  return {
    deposit,
    isLoading: isPending || isConfirming,
    isSuccess,
    txHash: hash,
  };
}
```

### 4.2 数据查询 Hooks

```tsx
// src/hooks/queries/useBridgeHistory.ts

import { useQuery } from '@tanstack/react-query';
import { graphqlClient } from '@/lib/graphql/client';
import { BRIDGE_HISTORY_QUERY } from '@/lib/graphql/queries/bridge';

interface UseBridgeHistoryOptions {
  address?: string;
  status?: 'PENDING' | 'PROCESSING' | 'COMPLETED';
  first?: number;
  skip?: number;
}

export function useBridgeHistory(options: UseBridgeHistoryOptions) {
  const { address, status, first = 10, skip = 0 } = options;

  return useQuery({
    queryKey: ['bridgeHistory', address, status, first, skip],
    queryFn: async () => {
      const data = await graphqlClient.request(BRIDGE_HISTORY_QUERY, {
        user: address?.toLowerCase(),
        status,
        first,
        skip,
      });
      return data.deposits;
    },
    enabled: !!address,
    refetchInterval: 30000, // 30秒刷新
  });
}
```

---

## 5. 国际化配置

### 5.1 翻译文件结构

```json
// messages/en.json
{
  "common": {
    "connectWallet": "Connect Wallet",
    "disconnect": "Disconnect",
    "balance": "Balance",
    "amount": "Amount",
    "confirm": "Confirm",
    "cancel": "Cancel",
    "loading": "Loading...",
    "error": "Error",
    "success": "Success",
    "viewMore": "View More",
    "viewAll": "View All"
  },
  "nav": {
    "dashboard": "Dashboard",
    "bridge": "Bridge",
    "ico": "ICO",
    "treasury": "Treasury",
    "rmh": "RMH",
    "dao": "DAO"
  },
  "dashboard": {
    "title": "Dashboard",
    "globalStats": "Global Stats",
    "tvl": "Total Value Locked",
    "circulation": "USDR Circulation",
    "icoProgress": "ICO Progress",
    "holders": "RMH Holders",
    "myAssets": "My Assets",
    "recentBridge": "Recent Bridge",
    "activeProposals": "Active Proposals",
    "quickActions": "Quick Actions"
  },
  "bridge": {
    "title": "Cross-Chain Bridge",
    "deposit": "Deposit",
    "withdraw": "Withdraw",
    "youWillReceive": "You will receive",
    "estimatedTime": "Estimated time",
    "minutes": "minutes",
    "history": "Bridge History",
    "status": {
      "pending": "Pending",
      "processing": "Processing",
      "completed": "Completed"
    },
    "errors": {
      "insufficientBalance": "Insufficient balance"
    }
  },
  "ico": {
    "title": "Token Sale",
    "currentRound": "Current Round",
    "roundA": "Round A",
    "roundB": "Round B",
    "target": "Target",
    "raised": "Raised",
    "remaining": "Remaining",
    "rate": "Rate",
    "invest": "Invest",
    "myInvestment": "My Investment",
    "totalInvested": "Total Invested",
    "pendingRMH": "Pending RMH",
    "releaseStatus": "Release Status"
  },
  "treasury": {
    "title": "Treasury",
    "overview": "Overview",
    "initialBalance": "Initial Balance",
    "currentBalance": "Current Balance",
    "totalSpent": "Total Spent",
    "income": "Income",
    "expenses": "Expenses",
    "viewInSafe": "View in Safe"
  },
  "rmh": {
    "title": "RMH Token",
    "totalSupply": "Total Supply",
    "circulating": "Circulating",
    "locked": "Locked",
    "allocation": "Allocation",
    "vesting": "Vesting Status",
    "myHoldings": "My Holdings",
    "walletBalance": "Wallet Balance",
    "lockedBalance": "Locked Balance",
    "claimable": "Claimable",
    "claim": "Claim",
    "delegate": "Delegate",
    "votingPower": "Voting Power",
    "leaderboard": "Holder Leaderboard"
  },
  "dao": {
    "title": "Governance",
    "proposals": "Proposals",
    "status": {
      "active": "Active",
      "passed": "Passed",
      "rejected": "Rejected",
      "cancelled": "Cancelled"
    },
    "vote": {
      "for": "For",
      "against": "Against",
      "abstain": "Abstain"
    },
    "participation": "Participation",
    "threshold": "Threshold",
    "endsIn": "Ends in",
    "myVotes": "My Votes"
  }
}
```

```json
// messages/zh.json
{
  "common": {
    "connectWallet": "连接钱包",
    "disconnect": "断开连接",
    "balance": "余额",
    "amount": "金额",
    "confirm": "确认",
    "cancel": "取消",
    "loading": "加载中...",
    "error": "错误",
    "success": "成功",
    "viewMore": "查看更多",
    "viewAll": "查看全部"
  },
  "nav": {
    "dashboard": "仪表盘",
    "bridge": "跨链桥",
    "ico": "融资",
    "treasury": "金库",
    "rmh": "RMH",
    "dao": "治理"
  },
  "dashboard": {
    "title": "仪表盘",
    "globalStats": "生态概览",
    "tvl": "锁仓总值",
    "circulation": "USDR 流通量",
    "icoProgress": "融资进度",
    "holders": "RMH 持有人",
    "myAssets": "我的资产",
    "recentBridge": "最近跨链",
    "activeProposals": "进行中的提案",
    "quickActions": "快捷操作"
  },
  "bridge": {
    "title": "跨链桥",
    "deposit": "存入",
    "withdraw": "提取",
    "youWillReceive": "预计获得",
    "estimatedTime": "预计时间",
    "minutes": "分钟",
    "history": "跨链记录",
    "status": {
      "pending": "等待中",
      "processing": "处理中",
      "completed": "已完成"
    },
    "errors": {
      "insufficientBalance": "余额不足"
    }
  },
  "ico": {
    "title": "代币融资",
    "currentRound": "当前轮次",
    "roundA": "A 轮",
    "roundB": "B 轮",
    "target": "目标",
    "raised": "已募",
    "remaining": "剩余",
    "rate": "兑换比例",
    "invest": "投资",
    "myInvestment": "我的投资",
    "totalInvested": "总投资额",
    "pendingRMH": "待释放 RMH",
    "releaseStatus": "释放状态"
  },
  "treasury": {
    "title": "金库",
    "overview": "概览",
    "initialBalance": "初始总额",
    "currentBalance": "当前余额",
    "totalSpent": "已支出",
    "income": "入金记录",
    "expenses": "支出记录",
    "viewInSafe": "在 Safe 中查看"
  },
  "rmh": {
    "title": "RMH 代币",
    "totalSupply": "总发行量",
    "circulating": "流通量",
    "locked": "锁仓量",
    "allocation": "分配情况",
    "vesting": "释放状态",
    "myHoldings": "我的持仓",
    "walletBalance": "钱包余额",
    "lockedBalance": "锁仓余额",
    "claimable": "可领取",
    "claim": "领取",
    "delegate": "委托",
    "votingPower": "投票权",
    "leaderboard": "持有者排行"
  },
  "dao": {
    "title": "治理",
    "proposals": "提案",
    "status": {
      "active": "进行中",
      "passed": "已通过",
      "rejected": "未通过",
      "cancelled": "已取消"
    },
    "vote": {
      "for": "赞成",
      "against": "反对",
      "abstain": "弃权"
    },
    "participation": "参与率",
    "threshold": "通过门槛",
    "endsIn": "剩余时间",
    "myVotes": "我的投票"
  }
}
```

---

## 6. 响应式设计

### 6.1 断点策略

```tsx
// tailwind.config.ts
export default {
  theme: {
    screens: {
      'sm': '640px',   // 手机横屏
      'md': '768px',   // 平板
      'lg': '1024px',  // 笔记本
      'xl': '1280px',  // 桌面
      '2xl': '1536px', // 大桌面
    },
  },
}
```

### 6.2 响应式组件示例

```tsx
// 响应式数据表格
export function ResponsiveDataTable({ data, columns }) {
  const isMobile = useMediaQuery('(max-width: 768px)');

  if (isMobile) {
    return (
      <div className="space-y-4">
        {data.map((item) => (
          <Card key={item.id}>
            <CardContent className="p-4">
              {columns.map((col) => (
                <div key={col.key} className="flex justify-between py-1">
                  <span className="text-muted-foreground">{col.label}</span>
                  <span>{col.render(item)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map((col) => (
            <TableHead key={col.key}>{col.label}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.map((item) => (
          <TableRow key={item.id}>
            {columns.map((col) => (
              <TableCell key={col.key}>{col.render(item)}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
```

---

## 7. 环境变量

```bash
# .env.example

# RPC 节点
NEXT_PUBLIC_ARBITRUM_RPC_URL=https://arb-mainnet.g.alchemy.com/v2/xxx
NEXT_PUBLIC_RMC_RPC_URL=https://rpc.rmc.network

# 合约地址
NEXT_PUBLIC_ARB_USDC_VAULT=0x...
NEXT_PUBLIC_CROWD_DEPOSIT=0x...
NEXT_PUBLIC_RMH=0x...
NEXT_PUBLIC_INVESTOR_VESTING=0x...
NEXT_PUBLIC_TEAM_VESTING=0x...
NEXT_PUBLIC_SAFE_ADDRESS=0x...

# 代币地址
NEXT_PUBLIC_USDC_ADDRESS=0x...
NEXT_PUBLIC_USDR_ADDRESS=0x...

# Subgraph
NEXT_PUBLIC_SUBGRAPH_BRIDGE_URL=https://api.studio.thegraph.com/query/xxx/rmc-bridge/v1
NEXT_PUBLIC_SUBGRAPH_ICO_URL=https://api.studio.thegraph.com/query/xxx/rmc-ico/v1

# 第三方服务
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=xxx
NEXT_PUBLIC_SNAPSHOT_SPACE=rmc.eth

# Relayer API (如需要)
NEXT_PUBLIC_RELAYER_API_URL=https://api.rmc.network/relayer
```

---

## 8. 开发计划

### Phase 1: 基础搭建 (Week 1)

- [x] 项目初始化
- [ ] 基础布局组件 (Header, Footer, Sidebar)
- [ ] wagmi + RainbowKit 配置
- [ ] 国际化配置
- [ ] shadcn/ui 组件安装

### Phase 2: 核心功能 (Week 2-3)

- [ ] Dashboard 页面
- [ ] Bridge 页面 + 跨链功能
- [ ] ICO 页面 + 投资功能
- [ ] Subgraph 集成

### Phase 3: 完善功能 (Week 4)

- [ ] Treasury 页面
- [ ] RMH 页面 + 领取功能
- [ ] DAO 页面 + Snapshot 集成
- [ ] 响应式适配

### Phase 4: 优化上线 (Week 5)

- [ ] 性能优化
- [ ] 测试
- [ ] 部署
