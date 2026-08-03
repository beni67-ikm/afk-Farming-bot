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

const BOTTOM_CHEST_POS = new Vec3(17323, -52, -897); // Empty glass bottle supply chest
const WATER_STAND_POS = new Vec3(17327, -52, -898); // Solid ground near water
const WATER_SOURCE_POS = new Vec3(17328, -53, -898); // Actual water block

const BREW_INPUT_CHEST_1 = new Vec3(17323, -49, -900); // Farm 1 Input
const BREW_INPUT_CHEST_2 = new Vec3(17323, -49, -901); // Farm 2 Input

const BREWING_CHEST_POSITIONS = [
  new Vec3(17323, -49, -900),
  new Vec3(17323, -49, -899),
  // Add any other brewing chest locations here...
];

const STORAGE_CHESTS = [
  new Vec3(17327, -52, -906),
  new Vec3(17327, -52, -907),
  new Vec3(17327, -52, -908),
  new Vec3(17327, -52, -909),
  new Vec3(17327, -52, -910),
  new Vec3(17327, -52, -911),
];

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const randomDelay = (min = 450, max = 750) => sleep(Math.floor(Math.random() * (max - min + 1)) + min);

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

  async function gotoBlock(pos) {
    // If bot is already within 3.5 blocks of the target, don't try pathfinding!
    if (bot.entity.position.distanceTo(pos) <= 3.5) {
      return;
    }

    // Otherwise proceed with short pathfinding
    const defaultMove = new Movements(bot);
    defaultMove.canDig = false;
    defaultMove.allow1by1towers = false;
    defaultMove.allowParkour = false;
    defaultMove.allowSprinting = false;
    bot.pathfinder.setMovements(defaultMove);

    try {
      await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 2.0));
    } catch (err) {
      // If pathfinding fails, proceed anyway if close enough
    }
  }

  async function interactWithChest(pos) {
    await gotoBlock(pos);
    const block = bot.blockAt(pos);
    if (!block) throw new Error(`Block at ${pos} is not loaded!`);

    await bot.lookAt(block.position.offset(0.5, 0.5, 0.5));
    await randomDelay(250, 400);

    const container = await bot.openContainer(block);

    const containerTitle = (container.title || '').toLowerCase();
    if (containerTitle.includes('brew') || container.type === 'minecraft:brewing_stand') {
      console.log(`[SAFETY ALERT] Opened Brewing Stand at ${pos} instead of Chest! Closing UI...`);
      try { container.close(); } catch (e) { }
      throw new Error(`Target at ${pos} is a Brewing Stand, not a Chest.`);
    }

    return container;
  }

  async function pressButton(buttonPos, standPos, buttonName) {
    console.log(`Pressing ${buttonName}...`);

    if (standPos) {
      await gotoBlock(standPos);
    } else {
      await gotoBlock(buttonPos);
    }

    const buttonBlock = bot.blockAt(buttonPos);
    if (buttonBlock) {
      await bot.lookAt(buttonBlock.position.offset(0.5, 0.5, 0.5));
      await randomDelay(250, 400);
      await bot.activateBlock(buttonBlock);
      await randomDelay(400, 600);
    } else {
      console.log(`Warning: ${buttonName} block not loaded at ${buttonPos}!`);
    }
  }

  bot.on('respawn', () => {
    console.log('[STATE] Bot respawned / changed world dimension.');
    isQueued = false;
    isInOpLifesteal = true;
    bot.physics.enabled = true;
    startFarmLoop();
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
        startFarmLoop();
      }
    }

    const isTpaPrompt =
      lowerText.includes('has requested that you teleport to them') ||
      lowerText.includes('to teleport, type /tpaccept');

    if (isTpaPrompt) {
      console.log('[TPA] Accepting teleport request...');
      await randomDelay(800, 1200);
      bot.chat('/tpaccept');

      isQueued = false;
      isInOpLifesteal = true;
      bot.physics.enabled = true;
      startFarmLoop();
    }
  });

  // --- CORE FARMING ROUTINE ---
  async function runFarmCycle() {
    if (isBusy || !isInOpLifesteal) return;
    isBusy = true;

    try {
      console.log(`\n================ [DOUBLE FARM CYCLE: ${new Date().toLocaleTimeString()}] ================`);

      let foundCraftedPotions = false;

      // STEP 1: Harvest Output Chests
      console.log('Step 1: Collecting crafted items from output chests...');
      const outputChests = [OUTPUT_CHEST_1_POS, OUTPUT_CHEST_2_POS];

      for (const chestPos of outputChests) {
        try {
          const outputChest = await interactWithChest(chestPos);
          const outputItems = outputChest.containerItems();

          for (const item of outputItems) {
            if (item.name.includes('potion')) {
              await outputChest.withdraw(item.type, null, item.count);
              await randomDelay(200, 400);
              foundCraftedPotions = true;
            }
          }
          outputChest.close();
          await randomDelay(200, 400);
        } catch (err) {
          console.log(` -> Skipping output chest at ${chestPos}: ${err.message}`);
        }
      }

      // STEP 2: Store Crafted Potions
      let potionsToStore = getCraftedPotions();

      if (potionsToStore.length > 0) {
        console.log(`Step 2: Storing ${potionsToStore.length} item stack(s) of crafted potions...`);
        for (const chestPos of STORAGE_CHESTS) {
          if (potionsToStore.length === 0) break;

          try {
            const storageChest = await interactWithChest(chestPos);
            for (const item of potionsToStore) {
              try {
                await storageChest.deposit(item.type, null, item.count);
                await randomDelay(200, 400);
              } catch (e) {
                break;
              }
            }
            storageChest.close();
            await randomDelay(200, 300);
            potionsToStore = getCraftedPotions();
          } catch (e) {
            console.error(` -> Storage error at ${chestPos}:`, e.message);
          }
        }
      }

      // STEP 3: Smart Inventory Check
      let heldWaterBottles = getWaterBottles();
      let emptyBottles = bot.inventory.items().filter(i => i.name === 'glass_bottle');

      console.log(`[INVENTORY PRE-CHECK] Water Bottles: ${heldWaterBottles.length} stack(s), Empty Bottles: ${emptyBottles.length} stack(s).`);

      // STEP 4: Grab Empty Glass Bottles (If empty)
      if (heldWaterBottles.length === 0 && emptyBottles.length === 0) {
        console.log('Step 4: Grabbing glass bottles from supply chest...');
        if (!isInOpLifesteal) return;
        try {
          const groundChest = await interactWithChest(BOTTOM_CHEST_POS);
          const emptyBottleItem = groundChest.containerItems().find(i => i.name === 'glass_bottle');

          if (emptyBottleItem) {
            await groundChest.withdraw(emptyBottleItem.type, null, Math.min(emptyBottleItem.count, 24));
            await randomDelay(200, 400);
          }
          groundChest.close();
          await randomDelay(200, 300);
        } catch (err) {
          console.log(` -> Bottle chest issue: ${err.message}`);
        }
      } else {
        console.log('Step 4: [SKIPPED] Bot already has bottles in inventory.');
      }

      if (!isInOpLifesteal) return; // HARD STOP IF DISCONNECTED

      // STEP 5: Fill Glass Bottles (Raw Protocol Packet - Real Water Fill)
      emptyBottles = bot.inventory.items().filter(i => i.name === 'glass_bottle');
      if (emptyBottles.length > 0) {
        const freeSlots = bot.inventory.emptySlotCount();
        console.log(`Step 5: Filling bottles at water source (${freeSlots} slots available)...`);

        if (freeSlots > 0) {
          if (bot.entity.position.distanceTo(WATER_STAND_POS) > 2.5) {
            await gotoBlock(WATER_STAND_POS);
          }

          // Solid floor block right under the water source
          const floorPos = WATER_SOURCE_POS.offset(0, -1, 0);
          const maxToFill = Math.min(freeSlots, 18);
          let filledCount = 0;

          for (const stack of emptyBottles) {
            if (!isInOpLifesteal || filledCount >= maxToFill) break;

            await bot.equip(stack.type, 'hand');
            await sleep(400);

            for (let i = 0; i < stack.count; i++) {
              if (!isInOpLifesteal) break;

              if (bot.inventory.emptySlotCount() === 0 || filledCount >= maxToFill) break;

              // Force look pitch directly into the water pool
              await bot.lookAt(WATER_SOURCE_POS.offset(0.5, 0.5, 0.5));
              await sleep(150);

              // Direct Protocol Packet: Sends exact interaction on top face of the block under water
              bot._client.write('use_item_on', {
                hand: 0, // Main hand
                location: { x: floorPos.x, y: floorPos.y, z: floorPos.z },
                direction: 1, // Top face (Y+)
                cursorX: 0.5,
                cursorY: 1.0,
                cursorZ: 0.5,
                insideBlock: false,
                sequence: 0
              });

              await randomDelay(1200, 1500);

              // Check if inventory updated with a potion
              const potionsInInv = bot.inventory.items().filter(item => item.name === 'potion').length;
              if (potionsInInv > filledCount) {
                filledCount = potionsInInv;
                console.log(`[WATER] BOTTLE FILLED! (${filledCount}/${maxToFill})`);
              }
            }
          }
        }
      } else {
        console.log('Step 5: [SKIPPED] No empty glass bottles to fill.');
      }


      // STEP 6: Deposit Bottles into Brewing Stand Chests
      const waterBottlesToDeposit = bot.inventory.items().filter(i => i.name === 'potion');
      let totalDeposited = 0;

      if (waterBottlesToDeposit.length > 0) {
        console.log(`Step 6: Depositing ${waterBottlesToDeposit.length} stack(s) of water bottles...`);

        for (const chestPos of BREWING_CHEST_POSITIONS) {
          if (!isInOpLifesteal) return;

          try {
            await gotoBlock(chestPos);
            await sleep(300);

            const chestBlock = bot.blockAt(chestPos);
            if (!chestBlock) continue;

            const chest = await bot.openContainer(chestBlock);
            console.log(`[DEPOSIT] Opened brewing chest at ${chestPos}`);

            for (const item of bot.inventory.items().filter(i => i.name === 'potion')) {
              await chest.deposit(item.type, null, item.count);
              totalDeposited += item.count;
              await randomDelay(200, 350);
            }

            chest.close();
            await sleep(300);

            if (bot.inventory.items().filter(i => i.name === 'potion').length === 0) {
              console.log('[DEPOSIT] All water bottles deposited successfully!');
              break;
            }
          } catch (err) {
            console.log(`[DEPOSIT ERROR] Could not interact with chest at ${chestPos}: ${err.message}`);
          }
        }
      } else {
        console.log('Step 6: [SKIPPED] No water bottles in inventory to deposit.');
      }

      // ================= BUTTON RELOAD TRIGGER GUARD =================
      // ONLY trigger buttons if potions were harvested in Step 1/2 OR deposited in Step 6!
      if (harvestedPotionsCount > 0 || totalDeposited > 0) {
        console.log('Step 7: Brewing confirmed complete! Triggering reload buttons & auto-invis...');
        await pressReloadButtons();
      } else {
        console.log('[SAFETY SKIPPED]: No items harvested or deposited this cycle. Reload buttons were NOT pressed.');
      }

      // STEP 7: Trigger Reload Buttons & Invisibility Splash
      if (foundCraftedPotions) {
        console.log('Step 6: Brewing confirmed complete! Triggering reload buttons & auto-invis...');

        await pressButton(ACACIA_BUTTON_POS, null, 'Acacia Button (Farm 1)');
        await pressButton(DARK_OAK_BUTTON_POS, null, 'Dark Oak Button (Farm 2)');
        await pressButton(CHERRY_BUTTON_POS, DISPENSER_STAND_POS, 'Cherry Button (Auto-Invis)');

        console.log('Standing in front of dispenser to receive invisibility splash...');
        await sleep(1500);
      } else {
        console.log('[SAFETY SKIPPED]: No brewed potions were harvested this cycle. Reload buttons were NOT pressed.');
      }

      console.log('================ [DOUBLE FARM CYCLE COMPLETE] ================');

    } catch (err) {
      console.error('[CYCLE ERROR]:', err.message);
    } finally {
      isBusy = false;
    }
  }

  function startFarmLoop() {
    if (farmInterval) clearInterval(farmInterval);

    console.log('[LOOP] Starting double farm loop...');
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
    bot.physics.enabled = false; // Prevents server drift from cancelling tp
  }

  bot.on('error', (err) => console.error('[BOT ERROR]', err.message));
  bot.on('kicked', (reason) => {
    console.log('[KICKED]', reason);
    isInOpLifesteal = false;
    isBusy = false;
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
  // Automatically freeze when respawning or switching worlds to avoid combat log/TP cancel
  bot.on('respawn', () => {
    console.log('[STATE] Bot respawned / TP detected. Freezing physics...');
    freezeBot();

    // Unfreeze physics after 3 seconds once TP is fully confirmed by server
    setTimeout(() => {
      bot.physics.enabled = true;
      console.log('[STATE] Physics re-enabled after TP.');
    }, 3000);
  });

  // Handle /tpaccept or teleport chat messages cleanly
  bot.on('message', (message) => {
    const msg = message.toString();

    if (msg.includes('has requested to teleport') || msg.includes('has requested that you teleport')) {
      console.log('[TP] Teleport request detected. Halting movement...');
      freezeBot();

      // Slight delay before accepting so movement packets settle
      setTimeout(() => {
        bot.chat('/tpaccept');
      }, 1000);
    }
  });
}

createBotInstance();