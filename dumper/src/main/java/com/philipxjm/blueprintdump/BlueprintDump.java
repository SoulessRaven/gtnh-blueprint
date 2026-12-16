package com.philipxjm.blueprintdump;

import net.minecraftforge.client.ClientCommandHandler;

import cpw.mods.fml.common.FMLCommonHandler;
import cpw.mods.fml.common.Loader;
import cpw.mods.fml.common.Mod;
import cpw.mods.fml.common.event.FMLInitializationEvent;
import cpw.mods.fml.common.event.FMLServerStartingEvent;
import cpw.mods.fml.common.event.FMLServerStoppingEvent;
import cpw.mods.fml.common.eventhandler.SubscribeEvent;
import cpw.mods.fml.common.gameevent.TickEvent;

/**
 * Helper mod for the GTNH Blueprint tool.
 *
 * <ul>
 * <li>{@code /blueprintdump} (client): writes every registered block, its
 * metadata variants, its shape family and its face textures to
 * {@code .minecraft/blueprint-dump.zip}. Nothing is sent to the server.</li>
 * <li>{@code /blueprintmultiblocks} (single player, needs StructureLib):
 * builds every multiblock StructureLib knows, at every size its hologram
 * offers, and writes them block for block to
 * {@code .minecraft/blueprint-multiblocks.zip}.</li>
 * <li>{@code /blueprintmachines} (single player, needs StructureLib): places
 * every single-block machine (GregTech machines and every other mod's
 * tile-entity blocks) from each side and writes the blocks, NBT and faces
 * to {@code .minecraft/blueprint-machines.zip}.</li>
 * <li>{@code /blueprintframes} (client): every GregTech frame box (one block,
 * metadata = material ID) with its name, material colour and faces, to
 * {@code .minecraft/blueprint-frames.zip}.</li>
 * <li>{@code /blueprintrecipes} (client): crafting, furnace, GregTech, assembly line and AE2
 * Inscriber recipes, plus which recipe maps each GregTech machine runs, to
 * {@code .minecraft/blueprint-recipes.zip}.</li>
 * </ul>
 * Nothing runs until a command is typed.
 */
@Mod(
    modid = BlueprintDump.MODID,
    version = Tags.VERSION,
    name = "BlueprintDump",
    acceptedMinecraftVersions = "[1.7.10]",
    acceptableRemoteVersions = "*")
public class BlueprintDump {

    public static final String MODID = "blueprintdump";

    @Mod.EventHandler
    public void init(FMLInitializationEvent event) {
        if (FMLCommonHandler.instance()
            .getSide()
            .isClient()) {
            ClientCommandHandler.instance.registerCommand(new DumpCommand());
            ClientCommandHandler.instance.registerCommand(new FrameCommand());
            ClientCommandHandler.instance.registerCommand(new RecipeCommand());
        }
        FMLCommonHandler.instance()
            .bus()
            .register(this);
    }

    @Mod.EventHandler
    public void serverStarting(FMLServerStartingEvent event) {
        if (Loader.isModLoaded("structurelib")) {
            event.registerServerCommand(new MultiblockCommand());
            event.registerServerCommand(new MachineCommand());
        }
    }

    @Mod.EventHandler
    public void serverStopping(FMLServerStoppingEvent event) {
        if (MultiblockDumper.current != null) {
            MultiblockDumper.current.abort();
            MultiblockDumper.current = null;
        }
        if (MachineDumper.current != null) {
            MachineDumper.current.abort();
            MachineDumper.current = null;
        }
    }

    @SubscribeEvent
    public void onServerTick(TickEvent.ServerTickEvent event) {
        if (event.phase != TickEvent.Phase.END) return;
        if (MultiblockDumper.current != null && !MultiblockDumper.current.tick()) MultiblockDumper.current = null;
        if (MachineDumper.current != null && !MachineDumper.current.tick()) MachineDumper.current = null;
    }
}
