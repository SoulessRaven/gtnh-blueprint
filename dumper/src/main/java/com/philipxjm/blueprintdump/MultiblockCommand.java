package com.philipxjm.blueprintdump;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import net.minecraft.command.CommandBase;
import net.minecraft.command.ICommandSender;
import net.minecraft.entity.player.EntityPlayerMP;
import net.minecraft.server.MinecraftServer;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.EnumChatFormatting;
import net.minecraft.world.WorldServer;
import net.minecraft.world.WorldType;

/**
 * {@code /blueprintmultiblocks list|start|stop|status [filter] [force]}.
 * Server side (the integrated server in single player), because it builds
 * real blocks. Run it in a throwaway superflat creative world.
 */
public class MultiblockCommand extends CommandBase {

    @Override
    public String getCommandName() {
        return "blueprintmultiblocks";
    }

    @Override
    public String getCommandUsage(ICommandSender sender) {
        return "/blueprintmultiblocks list|start|stop|status [filter] [force]";
    }

    @Override
    public int getRequiredPermissionLevel() {
        return 2;
    }

    @Override
    public void processCommand(ICommandSender sender, String[] args) {
        String sub = args.length > 0 ? args[0] : "status";
        String filter = null;
        boolean force = false;
        for (int i = 1; i < args.length; i++) {
            if (args[i].equals("force")) force = true;
            else filter = args[i];
        }
        File dir = MinecraftServer.getServer()
            .getFile(".");
        try {
            switch (sub) {
                case "list": {
                    EntityPlayerMP p = getCommandSenderAsPlayer(sender);
                    List<MultiblockDumper.Candidate> cs = MultiblockDumper.findCandidates(p.worldObj, filter);
                    StringBuilder sb = new StringBuilder();
                    int buildable = 0;
                    for (MultiblockDumper.Candidate c : cs) {
                        if (c.constructable) buildable++;
                        sb.append(c.key)
                            .append('\t')
                            .append(c.constructable ? "buildable" : "NOT-buildable")
                            .append('\t')
                            .append(c.display)
                            .append('\t')
                            .append(c.className)
                            .append('\n');
                    }
                    File f = new File(dir, "blueprint-multiblocks-list.txt");
                    try (FileOutputStream o = new FileOutputStream(f)) {
                        o.write(
                            sb.toString()
                                .getBytes(StandardCharsets.UTF_8));
                    }
                    say(
                        sender,
                        EnumChatFormatting.GREEN + ""
                            + cs.size()
                            + " multiblocks ("
                            + buildable
                            + " buildable), list in "
                            + f.getAbsolutePath());
                    return;
                }
                case "start": {
                    if (MultiblockDumper.current != null) {
                        say(sender, EnumChatFormatting.RED + "Already running: " + MultiblockDumper.current.status());
                        return;
                    }
                    EntityPlayerMP p = getCommandSenderAsPlayer(sender);
                    WorldServer w = (WorldServer) p.worldObj;
                    if (w.getWorldInfo()
                        .getTerrainType() != WorldType.FLAT && !force) {
                        say(
                            sender,
                            EnumChatFormatting.RED
                                + "This builds and removes thousands of blocks. Use a new superflat creative world, or add 'force'.");
                        return;
                    }
                    // A column 512 blocks east of the player, on a chunk corner.
                    int ox = ((int) Math.floor(p.posX) >> 4 << 4) + 512;
                    int oz = (int) Math.floor(p.posZ) >> 4 << 4;
                    List<MultiblockDumper.Candidate> cs = MultiblockDumper.findCandidates(w, filter);
                    if (cs.isEmpty()) {
                        say(sender, EnumChatFormatting.RED + "No multiblocks match " + filter);
                        return;
                    }
                    String name = filter == null ? "blueprint-multiblocks.zip"
                        : "blueprint-multiblocks-" + filter.replaceAll("[^A-Za-z0-9._-]", "_") + ".zip";
                    MultiblockDumper d = new MultiblockDumper(w, sender, new File(dir, name), ox, oz, cs);
                    d.start();
                    MultiblockDumper.current = d;
                    say(
                        sender,
                        EnumChatFormatting.GRAY + "Dumping "
                            + cs.size()
                            + " multiblocks at x="
                            + ox
                            + " z="
                            + oz
                            + ". The game will stutter; /blueprintmultiblocks status shows progress.");
                    return;
                }
                case "stop":
                    if (MultiblockDumper.current == null) say(sender, "Not running.");
                    else {
                        MultiblockDumper.current.abort();
                        MultiblockDumper.current = null;
                        say(sender, EnumChatFormatting.YELLOW + "Stopped. The zip is incomplete.");
                    }
                    return;
                default:
                    say(sender, MultiblockDumper.current == null ? "Not running." : MultiblockDumper.current.status());
            }
        } catch (Throwable t) {
            say(sender, EnumChatFormatting.RED + "Failed: " + t);
            t.printStackTrace();
        }
    }

    private static void say(ICommandSender sender, String msg) {
        sender.addChatMessage(new ChatComponentText(msg));
    }
}
