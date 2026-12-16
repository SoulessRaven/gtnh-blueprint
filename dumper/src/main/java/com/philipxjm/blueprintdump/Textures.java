package com.philipxjm.blueprintdump;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import javax.imageio.ImageIO;

import net.minecraft.block.Block;
import net.minecraft.tileentity.TileEntity;
import net.minecraft.util.IIcon;
import net.minecraft.world.IBlockAccess;
import net.minecraftforge.common.util.ForgeDirection;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

/**
 * Face textures the dumps need, shared by the multiblock and machine dumps:
 * plain block icons, icons read from a placed block, and GregTech machine
 * faces (composed from texture layers). Writes them, and the PNGs they name,
 * into the dump zip.
 */
class Textures {

    private static final Gson GSON = new GsonBuilder().disableHtmlEscaping()
        .create();

    /** Every icon name any record uses. */
    final Set<String> icons = new TreeSet<>();
    /** "mID/facing" -> six sides of texture layers, for GregTech machine blocks. */
    final Map<String, Object> gtTextures = new TreeMap<>();
    /** "name@meta" -> six icon names, for every block in any variant. */
    final Map<String, String[]> blockIcons = new TreeMap<>();

    /** Records the item-form icons of a block (side, meta), once per block@meta. */
    void noteIcons(Block b, int meta) {
        String ref = HintRecorder.blockRef(b, meta);
        if (blockIcons.containsKey(ref)) return;
        String[] names = new String[6];
        for (int side = 0; side < 6; side++) {
            try {
                IIcon icon = b.getIcon(side, meta);
                if (icon != null) {
                    names[side] = icon.getIconName();
                    icons.add(names[side]);
                }
            } catch (Throwable ignored) {}
        }
        blockIcons.put(ref, names);
    }

    /**
     * The six icons of a block as it stands in the world, which is how
     * machines show their front: the item form only knows metadata. Falls
     * back to the item icon per side when the world lookup fails.
     */
    String[] worldIcons(Block b, IBlockAccess w, int x, int y, int z) {
        int meta = w.getBlockMetadata(x, y, z);
        String[] names = new String[6];
        for (int side = 0; side < 6; side++) {
            IIcon icon = null;
            try {
                icon = b.getIcon(w, x, y, z, side);
            } catch (Throwable ignored) {}
            if (icon == null) {
                try {
                    icon = b.getIcon(side, meta);
                } catch (Throwable ignored) {}
            }
            if (icon != null) {
                names[side] = icon.getIconName();
                icons.add(names[side]);
            }
        }
        return names;
    }

    /**
     * GregTech machine blocks draw their faces from the machine, not the
     * block. Records the texture layers of each face (with the machine facing
     * the way it was placed) under "mID/facing", and returns that key.
     */
    String gtTextureKey(TileEntity te) {
        try {
            Method getMte = te.getClass()
                .getMethod("getMetaTileEntity");
            Object mte = getMte.invoke(te);
            if (mte == null) return null;
            int id = (Integer) te.getClass()
                .getMethod("getMetaTileID")
                .invoke(te);
            ForgeDirection front = (ForgeDirection) te.getClass()
                .getMethod("getFrontFacing")
                .invoke(te);
            String key = id + "/"
                + front.name()
                    .toLowerCase(Locale.ROOT);
            if (gtTextures.containsKey(key)) return key;
            Method getTexture = null;
            for (Method mm : mte.getClass()
                .getMethods()) {
                if (mm.getName()
                    .equals("getTexture") && mm.getParameterTypes().length == 6) {
                    getTexture = mm;
                    break;
                }
            }
            if (getTexture == null) return null;
            List<Object> sides = new ArrayList<>();
            for (int side = 0; side < 6; side++) {
                Object arr = getTexture.invoke(mte, te, ForgeDirection.getOrientation(side), front, -1, false, false);
                List<Map<String, Object>> layers = new ArrayList<>();
                walkTexture(arr, side, layers, 0);
                sides.add(layers);
            }
            gtTextures.put(key, sides);
            return key;
        } catch (NoSuchMethodException e) {
            return null;
        } catch (Throwable t) {
            return null;
        }
    }

    /**
     * A GregTech block that draws its own faces (IBlockWithTextures, such as
     * gt.blockframes): the texture layers of each side from the block's
     * getTextures(meta), under "block@meta". Returns that key, or null.
     */
    String gtBlockTextureKey(Block b, int meta) {
        String key = HintRecorder.blockRef(b, meta);
        if (gtTextures.containsKey(key)) return key;
        try {
            Object arr = b.getClass()
                .getMethod("getTextures", int.class)
                .invoke(b, meta);
            if (!(arr instanceof Object[])) return null;
            Object[] sides = (Object[]) arr;
            List<Object> out = new ArrayList<>();
            for (int side = 0; side < 6; side++) {
                List<Map<String, Object>> layers = new ArrayList<>();
                if (side < sides.length) walkTexture(sides[side], side, layers, 0);
                out.add(layers);
            }
            gtTextures.put(key, out);
            return key;
        } catch (Throwable t) {
            return null;
        }
    }

    /**
     * A GregTech pipe's six faces as drawn when that side is connected (an
     * open end) or not, under "mID/pipe-open" or "mID/pipe-closed". It is the
     * texture call GregTech's pipe renderer makes for each face, with the
     * connection mask all sides or none and no paint.
     */
    String gtPipeTextureKey(TileEntity te, boolean connected) {
        try {
            Object mte = te.getClass()
                .getMethod("getMetaTileEntity")
                .invoke(te);
            if (mte == null) return null;
            int id = (Integer) te.getClass()
                .getMethod("getMetaTileID")
                .invoke(te);
            String key = id + (connected ? "/pipe-open" : "/pipe-closed");
            if (gtTextures.containsKey(key)) return key;
            Method getTexture = null;
            for (Method mm : mte.getClass()
                .getMethods()) {
                Class<?>[] pt = mm.getParameterTypes();
                if (mm.getName()
                    .equals("getTexture") && pt.length == 6
                    && pt[2] == int.class
                    && pt[3] == int.class
                    && pt[4] == boolean.class) {
                    getTexture = mm;
                    break;
                }
            }
            if (getTexture == null) return null;
            List<Object> sides = new ArrayList<>();
            for (int side = 0; side < 6; side++) {
                Object arr = getTexture
                    .invoke(mte, te, ForgeDirection.getOrientation(side), connected ? 63 : 0, -1, connected, false);
                List<Map<String, Object>> layers = new ArrayList<>();
                walkTexture(arr, side, layers, 0);
                sides.add(layers);
            }
            gtTextures.put(key, sides);
            return key;
        } catch (Throwable t) {
            return null;
        }
    }

    /** Collects icon layers out of GregTech ITexture objects by reflection. */
    private void walkTexture(Object o, int side, List<Map<String, Object>> layers, int depth) {
        if (o == null || depth > 6) return;
        if (o instanceof Object[]) {
            for (Object e : (Object[]) o) walkTexture(e, side, layers, depth + 1);
            return;
        }
        short[] rgba = null;
        boolean glow = false;
        List<Object> nested = new ArrayList<>();
        IIcon icon = null;
        IIcon overlay = null;
        Block block = null;
        Integer meta = null;
        for (Class<?> k = o.getClass(); k != null && k != Object.class; k = k.getSuperclass()) {
            for (Field f : k.getDeclaredFields()) {
                if (java.lang.reflect.Modifier.isStatic(f.getModifiers())) continue;
                try {
                    f.setAccessible(true);
                    Object val = f.get(o);
                    if (val == null) continue;
                    String n = f.getName();
                    if (val instanceof short[] && n.toLowerCase(Locale.ROOT)
                        .contains("rgb")) rgba = (short[]) val;
                    else if (val instanceof Boolean && n.equals("glow")) glow = (Boolean) val;
                    else if (val instanceof Block) block = (Block) val;
                    else if (val instanceof Integer && n.toLowerCase(Locale.ROOT)
                        .contains("meta")) meta = (Integer) val;
                    else if (val instanceof Byte && n.toLowerCase(Locale.ROOT)
                        .contains("meta")) meta = (int) (Byte) val;
                    else if (val instanceof IIcon) icon = (IIcon) val;
                    else if (val.getClass()
                        .isArray()
                        && !val.getClass()
                            .getComponentType()
                            .isPrimitive()) {
                                if (val.getClass()
                                    .getComponentType()
                                    .getName()
                                    .contains("ITexture")) nested.add(val);
                            } else
                        if (implementsNamed(val.getClass(), "IIconContainer")) {
                            Object ic = val.getClass()
                                .getMethod("getIcon")
                                .invoke(val);
                            if (ic instanceof IIcon) icon = (IIcon) ic;
                            // GregTech draws the container's overlay, untinted, over the icon.
                            try {
                                Object ov = val.getClass()
                                    .getMethod("getOverlayIcon")
                                    .invoke(val);
                                if (ov instanceof IIcon) overlay = (IIcon) ov;
                            } catch (Throwable ignored) {}
                        } else if (implementsNamed(val.getClass(), "ITexture")) nested.add(val);
                } catch (Throwable ignored) {}
            }
        }
        if (icon == null && block != null) {
            try {
                icon = block.getIcon(side, meta == null ? 0 : meta);
            } catch (Throwable ignored) {}
        }
        if (icon != null) {
            Map<String, Object> layer = new LinkedHashMap<>();
            layer.put("icon", icon.getIconName());
            icons.add(icon.getIconName());
            if (rgba != null && rgba.length >= 3)
                layer.put("tint", String.format("#%02x%02x%02x", rgba[0] & 0xFF, rgba[1] & 0xFF, rgba[2] & 0xFF));
            if (glow) layer.put("glow", true);
            layers.add(layer);
        }
        if (overlay != null) {
            Map<String, Object> layer = new LinkedHashMap<>();
            layer.put("icon", overlay.getIconName());
            icons.add(overlay.getIconName());
            if (glow) layer.put("glow", true);
            layers.add(layer);
        }
        for (Object n : nested) walkTexture(n, side, layers, depth + 1);
    }

    static boolean implementsNamed(Class<?> c, String simple) {
        for (; c != null; c = c.getSuperclass()) {
            for (Class<?> i : c.getInterfaces()) {
                if (i.getSimpleName()
                    .equals(simple)) return true;
                if (implementsNamed(i, simple)) return true;
            }
        }
        return false;
    }

    /**
     * Writes gt-textures.json, block-icons.json, textures/ (one PNG per icon)
     * and missing-textures.txt.
     */
    void write(ZipOutputStream zip) throws Exception {
        put(zip, "gt-textures.json", GSON.toJson(gtTextures));
        put(zip, "block-icons.json", GSON.toJson(blockIcons));
        List<String> missing = new ArrayList<>();
        Set<String> written = new HashSet<>();
        for (String icon : icons) {
            String path = Dumper.texturePath(icon);
            if (!written.add(path)) continue;
            byte[] png = png(icon);
            if (png == null) {
                missing.add(icon);
                continue;
            }
            zip.putNextEntry(new ZipEntry("textures/" + path));
            zip.write(png);
            zip.closeEntry();
        }
        put(zip, "missing-textures.txt", String.join("\n", missing));
    }

    static void put(ZipOutputStream zip, String name, String text) throws Exception {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(text.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    private static byte[] png(String icon) {
        if (icon.startsWith("MISSING_ICON_") || icon.equals("missingno")) return null;
        String domain = "minecraft", path = icon;
        int colon = icon.indexOf(':');
        if (colon >= 0) {
            domain = icon.substring(0, colon);
            path = icon.substring(colon + 1);
        }
        BufferedImage img = Dumper.sourceImage(domain, path);
        if (img == null && !domain.equals(domain.toLowerCase())) img = Dumper.sourceImage(domain.toLowerCase(), path);
        if (img == null) return null;
        try {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            ImageIO.write(img, "png", bytes);
            return bytes.toByteArray();
        } catch (Throwable t) {
            return null;
        }
    }
}
