-- CreateTable
CREATE TABLE "ShopAgent" (
    "shop" TEXT NOT NULL PRIMARY KEY,
    "plan" TEXT,
    "agentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'not_started',
    "lastError" TEXT,
    "mcpToken" TEXT NOT NULL,
    "phoneRequested" BOOLEAN NOT NULL DEFAULT false,
    "emailRequested" BOOLEAN NOT NULL DEFAULT false,
    "widgetGreeting" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopAgent_mcpToken_key" ON "ShopAgent"("mcpToken");
