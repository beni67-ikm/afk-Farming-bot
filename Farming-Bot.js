const mineflayer = require('mineflayer');
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');
const { GoalNear } = goals;
const { Vec3 } = require('vec3');

// --- CONFIGURATION ---
const BOT_PASSWORD = 'FarmerTryhard768';
const TARGET_USER = 'beni_ikm';

// --- COORDINATES ---
const ACACIA_BUTTON_POS = new Vec3(17319, -52, -901); // Farm 1 Button
const DARK_OAK_BUTTON_POS = new Vec3(17319, -52, -900); // Farm 2 Button
const CHERRY_BUTTON_POS = new Vec3(17318, -52, -895); // Auto-Invis Machine Button

const DISPENSER_STAND_POS = new Vec3(17318, -52, -896);

const OUTPUT_CHEST_1_POS = new Vec3(17320, -51, -900); // Tower 1 Output
const OUTPUT_CHEST_2_POS = new Vec3(17320, -51, -901); // Tower 2 Output

const WATER_OUTPUT_CHEST_POS = new Vec3(17329, -56, -901); // Auto-Filler Output Chest (Bottom Chest)
const EXTRA_WATER_CHEST_POS = new Vec3(17329, -53, -900); // Extra Overflow Water Chest

const BREWING_CHEST_POSITIONS = [
  new Vec3(17323, -49, -900), // Farm 1 Input
  new Vec3(17323, -49, -901), // Farm 2 Input
];

const STORAGE_CHESTS = [
  new Vec3(17327, -52, -906),
  new Vec3(17327, -52, -907),
  new Vec3(17327, -52, -908),
  new Vec3(17327, -52, -909),
  new Vec3(17327, -52, -910),
  new Vec3(17327, -52, -911),
  new Vec3(17327, -52, -912),
  new Vec3(17327, -52, -913),
  new Vec3(17327, -52, -914),
  new Vec3(17327, -52, -915),
  new Vec3(17327, -52, -916),
  new Vec3(17327, -52, -917),
  new Vec3(17327, -52, -918),
  new Vec3(17327, -52, -919),
];

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const randomDelay = (min = 600, max = 950) => sleep(Math.floor(Math.random() * (max - min + 1)) + min);

let isBusy = false;
let farmInterval = null;

function createBotInstance() {
  console.log('--- Connecting to PikaNetwork ---');

  const bot = mineflayer.createBot({
    host: 'PLAY.PIKA-NETWORK.NET',
    port: 25565,
    username: 'FarmerTryhard67',
    version: '1.20.1',
    checkTimeoutInterval: 120 * 1000
  });

  bot.loadPlugin(pathfinder);

  let isQueued = false;
  let isInOpLifesteal = false;
  let hasJoined = false;

  process.on('uncaughtException', (err) => console.error('[ERROR] Uncaught Exception:', err.message));

  function getWaterBottles() {
    return bot.inventory.items().filter(item => {
      if (item.name !== 'potion') return false;
      const nbtString = JSON.stringify(item.nbt || {}).toLowerCase();
      return nbtString.includes('water') || !nbtString.includes('potion');
    });
  }

  function getCraftedPotions() {
    return bot.inventory.items().filter(item => {
      if (!item.name.includes('potion')) return false;
      return !getWaterBottles().some(w => w.slot === item.slot);
    });
  }

  async function ensureChunkLoaded(pos) {
    let retries = 0;
    while (retries < 20) {
      const block = bot.blockAt(pos);
      if (block && block.name !== 'air') return block;
      await sleep(500);
      retries++;
    }
    const fallbackBlock = bot.blockAt(pos);
    if (fallbackBlock) return fallbackBlock;
    throw new Error(`Block at ${pos} failed to load chunks.`);
  }

  async function gotoBlock(pos) {
    await ensureChunkLoaded(pos);
    if (bot.entity.position.distanceTo(pos) <= 2.2) {
      return;
    }

    const defaultMove = new Movements(bot);
    defaultMove.canDig = false;
    defaultMove.allow1by1towers = false;
    defaultMove.allowParkour = false;
    defaultMove.allowSprinting = false;
    bot.pathfinder.setMovements(defaultMove);

    try {
      await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 1.0));
      await randomDelay(300, 500);
    } catch (err) {}
  }

  async function interactWithChest(pos) {
    let attempts = 0;
    while (attempts < 5) {
      attempts++;
      try {
        await gotoBlock(pos);
        const block = await ensureChunkLoaded(pos);

        await bot.lookAt(block.position.offset(0.5, 0.5, 0.5));
        await randomDelay(400, 600);

        try {
          if (bot.currentWindow) {
            bot.closeWindow(bot.currentWindow);
            await sleep(400);
          }
        } catch (e) {}

        const openPromise = bot.openContainer(block);
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Container open timeout (safe abort)')), 7000)
        );

        const container = await Promise.race([openPromise, timeoutPromise]);

        const containerTitle = (container.title || '').toLowerCase();
        if (containerTitle.includes('brew') || container.type === 'minecraft:brewing_stand') {
          try { container.close(); } catch (e) { }
          throw new Error(`Target at ${pos} is a Brewing Stand, not a Chest.`);
        }

        await randomDelay(300, 500);
        return container;
      } catch (err) {
        if (attempts >= 5) throw err;
        console.log(`[RETRY] Retrying container open for ${pos} (Attempt ${attempts}/5)...`);
        await sleep(1000);
      }
    }
  }

  async function pressButton(buttonPos, standPos, buttonName) {
    console.log(`Pressing ${buttonName}...`);

    if (standPos) {
      await gotoBlock(standPos);
    } else {
      await gotoBlock(buttonPos);
    }

    const buttonBlock = await ensureChunkLoaded(buttonPos);
    if (buttonBlock) {
      await bot.lookAt(buttonBlock.position.offset(0.5, 0.5, 0.5));
      await randomDelay(350, 500);
      await bot.activateBlock(buttonBlock);
      await randomDelay(500, 700);
    }
  }

  async function ensureTotemInOffhand() {
    const offhandItem = bot.inventory.slots[45];
    if (offhandItem && offhandItem.name === 'totem_of_undying') {
      return; // Already equipped
    }

    const totem = bot.inventory.items().find(item => item.name === 'totem_of_undying');
    if (!totem) {
      console.log('[TOTEM] No totem of undying found in inventory!');
      return;
    }

    console.log('[TOTEM] Equipping Totem of Undying to offhand...');
    try {
      await bot.equip(totem, 'off-hand');
      await randomDelay(400, 600);
    } catch (err) {
      console.log(`[TOTEM ERROR] Failed to equip totem: ${err.message}`);
    }
  }

  bot.on('respawn', async () => {
    console.log('[STATE] Bot respawned / changed world dimension.');
    isQueued = false;
    isInOpLifesteal = false; // Require explicit confirmation we are back on lifesteal server chunks
    if (farmInterval) clearInterval(farmInterval);
    bot.physics.enabled = true;
    freezeBot();

    await sleep(4000);
    console.log('[LOGIN] Re-issuing server command to join OpLifesteal...');
    bot.chat('/server oplifesteal');
  });

  bot.on('spawn', async () => {
    if (isQueued) return;

    if (!hasJoined) {
      hasJoined = true;
      await sleep(4000);
      console.log('[LOGIN] Joining OpLifesteal...');
      bot.chat('/server oplifesteal');
    }
  });

  bot.on('windowOpen', async (win) => {
    if (!isInOpLifesteal) {
      await randomDelay(200, 400);
      try { bot.closeWindow(win); } catch (e) { }
    }
  });

  bot.on('message', async (jsonMessage) => {
    const text = jsonMessage.toString().replace(/\s+/g, ' ').trim();
    const lowerText = text.toLowerCase();

    if (!text || text.includes('Right click the Server Selector')) return;

    if (lowerText.includes('/login <password>') || lowerText.includes('type /login')) {
      console.log('[AUTH] Logging in...');
      await randomDelay(500, 1000);
      bot.chat(`/login ${BOT_PASSWORD}`);
      return;
    }

    if (lowerText.includes('/register <password>')) {
      console.log('[AUTH] Registering...');
      await randomDelay(500, 1000);
      bot.chat(`/register ${BOT_PASSWORD} ${BOT_PASSWORD}`);
      return;
    }

    if (lowerText.includes('queue') || lowerText.includes('position')) {
      if (!isQueued) {
        isQueued = true;
        bot.physics.enabled = false;
        console.log('[QUEUE] Entered queue - pausing physics...');
      }
      return;
    }

    if (lowerText.includes('lifesteal') || lowerText.includes('teleport')) {
      if (!isInOpLifesteal) {
        isQueued = false;
        isInOpLifesteal = true;
        bot.physics.enabled = true;
        console.log('[STATE] OpLifesteal presence confirmed!');
        
        // Wait a few seconds for chunks to fully stream in before launching cycle
        setTimeout(() => {
          startFarmLoop();
        }, 4000);
      }
    }

    const isTpaPrompt =
      lowerText.includes('has requested that you teleport to them') ||
      lowerText.includes('to teleport, type /tpaccept') ||
      lowerText.includes('has requested to teleport');

    if (isTpaPrompt) {
      console.log('[TP] Teleport request detected. Halting movement...');
      freezeBot();

      setTimeout(() => {
        bot.chat('/tpaccept');
        setTimeout(() => {
          isQueued = false;
          isInOpLifesteal = true;
          bot.physics.enabled = true;
          setTimeout(() => startFarmLoop(), 4000);
        }, 2000);
      }, 1200);
    }
  });

  // --- CORE FARMING ROUTINE ---
  async function runFarmCycle() {
    if (isBusy || !isInOpLifesteal) return;

    // Safety check: verify farm chunk is loaded before starting cycle
    const testBlock = bot.blockAt(ACACIA_BUTTON_POS);
    if (!testBlock || testBlock.name === 'air') {
      console.log('[SAFETY] Farm chunks not loaded yet. Skipping cycle and waiting...');
      return;
    }

    isBusy = true;

    try {
      console.log(`\n================ [SMART FARM CYCLE: ${new Date().toLocaleTimeString()}] ================`);
      await sleep(1500);

      // STEP 0: Clear inventory clutter first
      let existingPotions = getCraftedPotions();
      if (existingPotions.length > 0) {
        console.log('Step 0: Clearing existing crafted potions from inventory into storage vaults...');
        for (const chestPos of STORAGE_CHESTS) {
          if (existingPotions.length === 0) break;
          try {
            const storageChest = await interactWithChest(chestPos);
            for (const item of existingPotions) {
              if (existingPotions.length === 0) break;
              try {
                await storageChest.deposit(item.type, null, item.count);
                await randomDelay(300, 400);
              } catch (e) { break; }
            }
            try { storageChest.close(); } catch(e) {}
            await randomDelay(400, 600);
            existingPotions = getCraftedPotions();
          } catch (e) {}
        }
      }

      let existingWater = getWaterBottles();
      if (existingWater.length > 0) {
        console.log('Step 0: Clearing leftover water bottles from inventory into extra overflow chest...');
        try {
          const extraChest = await interactWithChest(EXTRA_WATER_CHEST_POS);
          for (const item of existingWater) {
            try {
              await extraChest.deposit(item.type, null, item.count);
              await randomDelay(300, 400);
            } catch (e) { break; }
          }
          try { extraChest.close(); } catch(e) {}
          await randomDelay(400, 600);
        } catch (e) {}
      }

      // STEP 1: Check actual empty slots in BOTH brewing chests
      console.log('Step 1: Inspecting brewing chests capacity...');
      let chestSpaces = [];

      for (const chestPos of BREWING_CHEST_POSITIONS) {
        if (!isInOpLifesteal) return;
        try {
          const chest = await interactWithChest(chestPos);
          
          let emptyCount = 0;
          const containerSlotsCount = chest.inventoryStart || 27;
          for (let i = 0; i < containerSlotsCount; i++) {
            if (!chest.slots[i]) {
              emptyCount++;
            }
          }

          try { chest.close(); } catch(e) {}
          
          console.log(`[INSPECT] Chest at ${chestPos} has ${emptyCount} empty slots.`);
          chestSpaces.push({ pos: chestPos, space: emptyCount, active: true });
          await randomDelay(400, 600);
        } catch (err) {
          console.log(`[INSPECT ERROR] Could not check chest ${chestPos}: ${err.message} -> Skipping this chest for the cycle.`);
          chestSpaces.push({ pos: chestPos, space: 0, active: false });
        }
      }

      // STEP 2 & 3: Fill valid brewing chests incrementally with clean inventory
      let activeChests = chestSpaces.filter(c => c.active && c.space > 0);
      if (activeChests.length === 0) {
        console.log('[AUTO-FILLER] No accessible or empty brewing chests found! Skipping bottle pickup.');
      } else {
        console.log('Step 2 & 3: Filling brewing chests incrementally...');
        
        for (const info of activeChests) {
          if (!info.active) continue;

          while (info.space > 0 && bot.inventory.emptySlotCount() > 0) {
            let maxGrab = Math.min(info.space, bot.inventory.emptySlotCount() * 64);
            let currentBottlesCount = getWaterBottles().reduce((sum, item) => sum + item.count, 0);
            let targetToGrab = Math.max(0, maxGrab - currentBottlesCount);

            if (targetToGrab > 0) {
              console.log(`[AUTO-FILLER] Grabbing up to ${targetToGrab} water bottles from source...`);
              try {
                const sourceChest = await interactWithChest(WATER_OUTPUT_CHEST_POS);
                const availableBottles = sourceChest.containerItems().filter(i => i.name === 'potion');

                let grabbed = 0;
                for (const item of availableBottles) {
                  if (grabbed >= targetToGrab || bot.inventory.emptySlotCount() === 0) break;
                  try {
                    await sourceChest.withdraw(item.type, null, Math.min(item.count, targetToGrab - grabbed));
                    grabbed += item.count;
                    await randomDelay(300, 500);
                  } catch (wErr) {
                    break;
                  }
                }
                try { sourceChest.close(); } catch(e) {}
                await randomDelay(400, 600);
              } catch (e) {
                console.log(` -> Auto-filler grab error: ${e.message}`);
                break;
              }
            }

            let bottlesToDeposit = getWaterBottles();
            if (bottlesToDeposit.length === 0) break;

            try {
              const chest = await interactWithChest(info.pos);
              console.log(`[DEPOSIT] Depositing bottles into brewing chest at ${info.pos}...`);

              let depositedThisBatch = 0;
              for (const item of bottlesToDeposit) {
                try {
                  await chest.deposit(item.type, null, item.count);
                  depositedThisBatch += item.count;
                  await randomDelay(250, 400);
                } catch (depErr) {
                  break;
                }
              }
              try { chest.close(); } catch(e) {}
              
              info.space -= depositedThisBatch;
              if (depositedThisBatch === 0) {
                console.log(`[DEPOSIT] Chest at ${info.pos} appears full or refused items. Marking inactive.`);
                info.active = false;
                break;
              }
              await randomDelay(400, 600);
            } catch (err) {
              console.log(`[DEPOSIT ERROR] Disabling chest at ${info.pos} due to error: ${err.message}`);
              info.active = false;
              break;
            }
          }
        }
      }

      if (!isInOpLifesteal) return;

      // EXTRA STEP: Store any remaining leftover water bottles into extra overflow chest
      let leftoverBottles = getWaterBottles();
      if (leftoverBottles.length > 0) {
        console.log(`[OVERFLOW] Storing remaining ${leftoverBottles.length} water bottle stack(s) into extra chest at (17329, -53, -900)...`);
        try {
          const extraChest = await interactWithChest(EXTRA_WATER_CHEST_POS);
          for (const item of leftoverBottles) {
            try {
              await extraChest.deposit(item.type, null, item.count);
              await randomDelay(300, 400);
            } catch (e) {
              break;
            }
          }
          try { extraChest.close(); } catch(e) {}
          await randomDelay(400, 600);
        } catch (e) {
          console.log(`[OVERFLOW ERROR] Could not store in extra chest: ${e.message}`);
        }
      }

      // STEP 4: Harvest Output Chests
      console.log('Step 4: Collecting crafted items from output chests...');
      const outputChests = [OUTPUT_CHEST_1_POS, OUTPUT_CHEST_2_POS];

      for (const chestPos of outputChests) {
        try {
          const outputChest = await interactWithChest(chestPos);
          const outputItems = outputChest.containerItems();

          for (const item of outputItems) {
            if (item.name.includes('potion')) {
              if (bot.inventory.emptySlotCount() === 0) {
                console.log(' -> Inventory full while collecting output items.');
                break;
              }
              await outputChest.withdraw(item.type, null, item.count);
              await randomDelay(300, 500);
            }
          }
          try { outputChest.close(); } catch(e) {}
          await randomDelay(400, 600);
        } catch (err) {
          console.log(` -> Skipping output chest at ${chestPos}: ${err.message}`);
        }
      }

      // STEP 5: Store Crafted Potions into Storage Vaults
      let potionsToStore = getCraftedPotions();

      if (potionsToStore.length > 0) {
        console.log(`Step 5: Storing ${potionsToStore.length} item stack(s) of crafted potions...`);
        for (const chestPos of STORAGE_CHESTS) {
          if (potionsToStore.length === 0) break;

          try {
            const storageChest = await interactWithChest(chestPos);
            for (const item of potionsToStore) {
              if (potionsToStore.length === 0) break;
              try {
                await storageChest.deposit(item.type, null, item.count);
                await randomDelay(300, 500);
              } catch (e) {
                break;
              }
            }
            try { storageChest.close(); } catch(e) {}
            await randomDelay(400, 600);
            potionsToStore = getCraftedPotions();
          } catch (e) {
            console.error(` -> Storage error at ${chestPos}:`, e.message);
          }
        }
      } else {
        console.log('Step 5: [SKIPPED] No crafted potions to store.');
      }

      if (!isInOpLifesteal) return;

      // EXTRA STEP: Double check and empty any leftover water bottles right before button triggers
      let finalCheckWater = getWaterBottles();
      if (finalCheckWater.length > 0) {
        console.log(`[FINAL CLEANUP] Storing remaining ${finalCheckWater.length} water bottle stack(s) into extra chest before button press...`);
        try {
          const extraChest = await interactWithChest(EXTRA_WATER_CHEST_POS);
          for (const item of finalCheckWater) {
            try {
              await extraChest.deposit(item.type, null, item.count);
              await randomDelay(300, 400);
            } catch (e) { break; }
          }
          try { extraChest.close(); } catch(e) {}
          await randomDelay(400, 600);
        } catch (e) {
          console.log(`[FINAL CLEANUP ERROR] Could not store water bottles: ${e.message}`);
        }
      }

      // EXTRA STEP: Equip Totem of Undying to offhand
      await ensureTotemInOffhand();

      // Reset interval back to standard 105s if active work was done
      if (farmInterval) clearInterval(farmInterval);
      farmInterval = setInterval(runFarmCycle, 105000);

      console.log('Step 6: Triggering reload buttons & auto-invis to progress cycle...');
      await pressButton(ACACIA_BUTTON_POS, null, 'Acacia Button (Farm 1)');
      await pressButton(DARK_OAK_BUTTON_POS, null, 'Dark Oak Button (Farm 2)');
      await pressButton(CHERRY_BUTTON_POS, DISPENSER_STAND_POS, 'Cherry Button (Auto-Invis)');

      console.log('Standing in front of dispenser to receive invisibility splash...');
      await sleep(1500);

      console.log('================ [SMART FARM CYCLE COMPLETE] ================');

    } catch (err) {
      console.error('[CYCLE ERROR]:', err.message);
    } finally {
      isBusy = false;
    }
  }

  function startFarmLoop() {
    if (farmInterval) clearInterval(farmInterval);

    console.log('[LOOP] Starting smart farm loop...');
    setTimeout(runFarmCycle, 1500);
    farmInterval = setInterval(runFarmCycle, 105000);
  }

  function freezeBot() {
    if (bot.pathfinder) {
      bot.pathfinder.stop();
      bot.pathfinder.setGoal(null);
    }
    bot.clearControlStates();
    bot.entity.velocity.set(0, 0, 0);
    bot.physics.enabled = false;
  }

  bot.on('error', (err) => console.error('[BOT ERROR]', err.message));
  bot.on('kicked', (reason) => {
    console.log('[KICKED]', reason);
    isInOpLifesteal = false;
    isBusy = false;
    if (farmInterval) clearInterval(farmInterval);
  });

  bot.on('end', (reason) => {
    console.log(`[DISCONNECT] Reason: ${reason}. Reconnecting in 10s...`);
    if (farmInterval) clearInterval(farmInterval);
    isBusy = false;
    isQueued = false;
    isInOpLifesteal = false;
    hasJoined = false;
    setTimeout(createBotInstance, 10000);
  });
}

createBotInstance();