package com.philipxjm.blueprintdump;

import java.io.File;
import java.io.FileOutputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipOutputStream;

import net.minecraft.block.Block;
import net.minecraft.client.Minecraft;
import net.minecraft.command.CommandBase;
import net.minecraft.command.ICommandSender;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.EnumChatFormatting;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

/**
 * {@code /blueprintframes} (client): writes every GregTech frame box to
 * {@code .minecraft/blueprint-frames.zip}. The frames are one block,
 * {@code gregtech:gt.blockframes}, whose metadata is the material ID (GTNH
 * allows metadata past 15), so the block dump, which stops at 15, saw three.
 * The list is the block's own creative list (every generated material with
 * metal items, as BlockFrameBox decides), and each frame's faces are the
 * texture layers the block draws: the material's frameGt icon tinted with its
 * colour, plus any overlay. Reads registries only; places nothing.
 */
public class FrameCommand extends CommandBase {

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting()
        .disableHtmlEscaping()
        .create();

    @Override
    public String getCommandName() {
        return "blueprintframes";
    }

    @Override
    public String getCommandUsage(ICommandSender sender) {
        return "/blueprintframes - write every GregTech frame box to blueprint-frames.zip";
    }

    @Override
    public int getRequiredPermissionLevel() {
        return 0;
    }

    @Override
    public boolean canCommandSenderUseCommand(ICommandSender sender) {
        return true;
    }

    @Override
    public void processCommand(ICommandSender sender, String[] args) {
        File out = new File(Minecraft.getMinecraft().mcDataDir, "blueprint-frames.zip");
        try {
            Block b = Block.getBlockFromName("gregtech:gt.blockframes");
            if (b == null) {
                say(sender, EnumChatFormatting.RED + "gregtech:gt.blockframes is not registered.");
                return;
            }
            List<ItemStack> stacks = new ArrayList<>();
            b.getSubBlocks(Item.getItemFromBlock(b), b.getCreativeTabToDisplayOn(), stacks);
            Textures tex = new Textures();
            List<Map<String, Object>> frames = new ArrayList<>();
            for (ItemStack s : stacks) {
                int meta = s.getItemDamage();
                Map<String, Object> f = new LinkedHashMap<>();
                f.put("meta", meta);
                f.put("display", s.getDisplayName());
                Object mat = material(b, meta);
                if (mat != null) {
                    f.put("material", field(mat, "mName"));
                    Object set = field(mat, "mIconSet");
                    if (set != null) f.put("iconSet", field(set, "mSetName"));
                    Object rgba = field(mat, "mRGBa");
                    if (rgba instanceof short[]) {
                        short[] c = (short[]) rgba;
                        f.put("rgba", new int[] { c[0], c[1], c[2], c.length > 3 ? c[3] : 0 });
                    }
                }
                f.put("faces", tex.gtBlockTextureKey(b, meta));
                frames.add(f);
            }
            try (ZipOutputStream zip = new ZipOutputStream(new FileOutputStream(out))) {
                Textures.put(zip, "frames.json", GSON.toJson(frames));
                tex.write(zip);
            }
            say(
                sender,
                EnumChatFormatting.GREEN + "Wrote "
                    + frames.size()
                    + " frame boxes ("
                    + tex.icons.size()
                    + " textures) to "
                    + out.getAbsolutePath());
        } catch (Throwable t) {
            say(sender, EnumChatFormatting.RED + "Frame dump failed: " + t);
            t.printStackTrace();
        }
    }

    /** BlockFrameBox.getMaterial(meta): GregTechAPI.sGeneratedMaterials[meta & 4095]. */
    private static Object material(Block b, int meta) {
        try {
            Method m = b.getClass()
                .getMethod("getMaterial", int.class);
            return m.invoke(null, meta);
        } catch (Throwable t) {
            return null;
        }
    }

    private static Object field(Object o, String name) {
        for (Class<?> k = o.getClass(); k != null; k = k.getSuperclass()) {
            try {
                Field f = k.getDeclaredField(name);
                f.setAccessible(true);
                return f.get(o);
            } catch (NoSuchFieldException ignored) {} catch (Throwable t) {
                return null;
            }
        }
        return null;
    }

    private static void say(ICommandSender sender, String msg) {
        sender.addChatMessage(new ChatComponentText(msg));
    }
}
