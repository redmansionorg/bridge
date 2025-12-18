# RMC Contracts Makefile
# All commands run inside Docker container

.PHONY: help build up down shell test deploy-local deploy-arbitrum deploy-rmc clean

# Default target
help:
	@echo "RMC Contracts - Available Commands"
	@echo ""
	@echo "Setup:"
	@echo "  make build          Build Docker image"
	@echo "  make up             Start containers (Foundry + Anvil)"
	@echo "  make down           Stop containers"
	@echo "  make shell          Open shell in Foundry container"
	@echo ""
	@echo "Development:"
	@echo "  make test           Run all tests"
	@echo "  make test-v         Run tests with verbose output"
	@echo "  make build-contracts Compile contracts"
	@echo "  make fmt            Format code"
	@echo "  make snapshot       Update gas snapshots"
	@echo ""
	@echo "Deployment:"
	@echo "  make deploy-local   Deploy to local Anvil"
	@echo "  make deploy-arbitrum Deploy to Arbitrum Sepolia"
	@echo "  make deploy-rmc     Deploy to RMC Testnet"
	@echo ""
	@echo "Cleanup:"
	@echo "  make clean          Remove build artifacts"
	@echo "  make clean-all      Remove everything including volumes"

# Docker commands
build:
	docker-compose build

up:
	docker-compose up -d

down:
	docker-compose down

shell:
	./scripts/docker-run.sh

# Development commands
test:
	./scripts/docker-run.sh forge test

test-v:
	./scripts/docker-run.sh forge test -vvv

test-gas:
	./scripts/docker-run.sh forge test --gas-report

build-contracts:
	./scripts/docker-run.sh forge build

fmt:
	./scripts/docker-run.sh forge fmt

snapshot:
	./scripts/docker-run.sh forge snapshot

# Deployment commands
deploy-local:
	./scripts/deploy-local.sh

deploy-arbitrum:
	./scripts/deploy-testnet.sh arbitrum-sepolia

deploy-rmc:
	./scripts/deploy-testnet.sh rmc-testnet

# Cleanup
clean:
	./scripts/docker-run.sh forge clean

clean-all:
	docker-compose down -v
	rm -rf cache out
