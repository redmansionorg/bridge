#!/bin/bash
# Helper script to run commands in the Foundry container

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

# Check if .env exists
if [ ! -f .env ]; then
    echo -e "${YELLOW}Warning: .env file not found. Copying from .env.example${NC}"
    cp .env.example .env
    echo -e "${YELLOW}Please edit .env with your configuration${NC}"
fi

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo -e "${RED}Error: Docker is not running${NC}"
    exit 1
fi

# Build if needed
if [ "$1" = "build" ]; then
    echo -e "${GREEN}Building Docker image...${NC}"
    docker-compose build
    exit 0
fi

# Start services if not running
if ! docker-compose ps | grep -q "rmc-contracts.*Up"; then
    echo -e "${GREEN}Starting containers...${NC}"
    docker-compose up -d
fi

# Run command in container
if [ $# -eq 0 ]; then
    # Interactive shell
    echo -e "${GREEN}Starting interactive shell...${NC}"
    docker-compose exec foundry bash
else
    # Run specific command
    docker-compose exec foundry "$@"
fi
