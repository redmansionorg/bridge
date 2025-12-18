# Foundry development environment
FROM ghcr.io/foundry-rs/foundry:latest

# Set working directory
WORKDIR /app

# Copy project files
COPY . .

# Install dependencies
RUN forge install OpenZeppelin/openzeppelin-contracts --no-commit || true

# Default command
CMD ["sh"]
