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
 * {@code /blueprintmachines list|start|stop|status [filter] [force]}.
 * The filter {@code pipes} takes only GregTech's pipes, cables, wires and
 * frames ({@code blueprint-machines-pipes.zip}).
 * Server side (the integrated server in single player): it places real
 * blocks. Run it in a throwaway superflat creative world.
 */
public class MachineCommand extends CommandBase {

    @Override
    public String getCommandName() {
        return "blueprintmachines";
    }

    @Override
    public String getCommandUsage(ICommandSender sender) {
        return "/blueprintmachines list|start|stop|status [filter] [force]";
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
                    List<MachineDumper.Candidate> cs = MachineDumper.findCandidates(p.worldObj, filter);
                    StringBuilder sb = new StringBuilder();
                    int gt = 0;
                    for (MachineDumper.Candidate c : cs) {
                        if (c.source.equals("gregtech")) gt++;
                        sb.append(c.key)
                            .append('\t')
                            .append(c.display)
                            .append('\t')
                            .append(c.className)
                            .append('\n');
                    }
                    File f = new File(dir, "blueprint-machines-list.txt");
                    try (FileOutputStream o = new FileOutputStream(f)) {
                        o.write(
                            sb.toString()
                                .getBytes(StandardCharsets.UTF_8));
                    }
                    say(
                        sender,
                        EnumChatFormatting.GREEN + ""
                            + cs.size()
                            + " machines ("
                            + gt
                            + " GregTech), list in "
                            + f.getAbsolutePath());
                    return;
                }
                case "start": {
                    if (MachineDumper.current != null) {
                        say(sender, EnumChatFormatting.RED + "Already running: " + MachineDumper.current.status());
                        return;
                    }
                    if (MultiblockDumper.current != null) {
                        say(sender, EnumChatFormatting.RED + "The multiblock dump is running; wait for it or stop it.");
                        return;
                    }
                    EntityPlayerMP p = getCommandSenderAsPlayer(sender);
                    WorldServer w = (WorldServer) p.worldObj;
                    if (w.getWorldInfo()
                        .getTerrainType() != WorldType.FLAT && !force) {
                        say(
                            sender,
                            EnumChatFormatting.RED
                                + "This places and removes thousands of blocks. Use a new superflat creative world, or add 'force'.");
                        return;
                    }
                    // One spot 256 blocks east of the player, up in the air.
                    int x = (int) Math.floor(p.posX) + 256;
                    int z = (int) Math.floor(p.posZ);
                    int y = Math.min(240, (int) Math.floor(p.posY) + 20);
                    List<MachineDumper.Candidate> cs = MachineDumper.findCandidates(w, filter);
                    if (cs.isEmpty()) {
                        say(sender, EnumChatFormatting.RED + "No machines match " + filter);
                        return;
                    }
                    String name = filter == null ? "blueprint-machines.zip"
                        : "blueprint-machines-" + filter.replaceAll("[^A-Za-z0-9._-]", "_") + ".zip";
                    MachineDumper d = new MachineDumper(w, sender, new File(dir, name), x, y, z, cs);
                    d.start();
                    MachineDumper.current = d;
                    say(
                        sender,
                        EnumChatFormatting.GRAY + "Dumping "
                            + cs.size()
                            + " machines at "
                            + x
                            + " "
                            + y
                            + " "
                            + z
                            + ". /blueprintmachines status shows progress.");
                    return;
                }
                case "stop":
                    if (MachineDumper.current == null) say(sender, "Not running.");
                    else {
                        MachineDumper.current.abort();
                        MachineDumper.current = null;
                        say(sender, EnumChatFormatting.YELLOW + "Stopped. The zip has what was done so far.");
                    }
                    return;
                default:
                    say(sender, MachineDumper.current == null ? "Not running." : MachineDumper.current.status());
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
