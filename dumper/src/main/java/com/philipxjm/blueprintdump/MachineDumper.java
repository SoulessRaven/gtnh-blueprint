package com.philipxjm.blueprintdump;

import java.io.File;
import java.io.FileOutputStream;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.zip.ZipOutputStream;

import net.minecraft.block.Block;
import net.minecraft.command.ICommandSender;
import net.minecraft.entity.item.EntityItem;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.init.Blocks;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.nbt.NBTTagCompound;
import net.minecraft.tileentity.TileEntity;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.EnumChatFormatting;
import net.minecraft.world.World;
import net.minecraft.world.WorldServer;
import net.minecraftforge.common.util.FakePlayerFactory;
import net.minecraftforge.common.util.ForgeDirection;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.gtnewhorizon.structurelib.alignment.constructable.IConstructable;
import com.gtnewhorizon.structurelib.alignment.constructable.IConstructableProvider;

import cpw.mods.fml.common.registry.GameData;

/**
 * Places every single-block machine in the world and writes what it became
 * to {@code blueprint-machines.zip}.
 *
 * <ul>
 * <li>GregTech: every registered machine that is not a multiblock controller.
 * Placed facing north; its faces are composed from GregTech's texture layers
 * like the multiblock hatches. Tier and tooltip come along.</li>
 * <li>GregTech pipes, cables, wires and frames (every {@code MetaPipeEntity},
 * GT++ and TecTech ones too): their thickness, kind and stats, and their six
 * faces twice, as GregTech draws a side that is connected and one that is
 * not, so the library can draw any set of connections. The filter
 * {@code pipes} dumps only these.</li>
 * <li>Every other block with a tile entity, one record per item variant.
 * Placed four times, by a player standing north, east, south and west of it,
 * clicking the floor. Each time the block and metadata in the world, the
 * tile entity's NBT, the six face icons as the world shows them, and the
 * block's bounds are recorded, so the library has the exact block (and NBT,
 * for schematics) for each facing instead of guessing a rotation.</li>
 * </ul>
 * One machine at a time at a single spot, cleared after each. The work is
 * spread over server ticks.
 */
public class MachineDumper {

    static final long BUDGET_NS = 40_000_000L;
    static final int NBT_LIMIT = 8192;
    static final int TOOLTIP_LINES = 12;

    static MachineDumper current;

    private static final Gson GSON = new GsonBuilder().disableHtmlEscaping()
        .create();

    /** Direction the placing player stands in, and its facing data. */
    static final String[] SIDES = { "north", "east", "south", "west" };
    private static final int[][] OFFSET = { { 0, -1 }, { 1, 0 }, { 0, 1 }, { -1, 0 } };
    /** Yaw of a player looking at the block from that side. */
    private static final float[] YAW = { 0f, 90f, 180f, 270f };

    final WorldServer world;
    final ICommandSender sender;
    final File out;
    final int x, y, z;
    final List<Candidate> candidates;
    final long started = System.currentTimeMillis();

    private ZipOutputStream zip;
    private final Textures textures = new Textures();
    private final List<Map<String, Object>> records = new ArrayList<>();
    private int index, failed;

    static class Candidate {

        String key; // gregtech:<mID> or registry@itemDamage
        String source; // gregtech or block
        int mteId = -1;
        Block block;
        Item item;
        int damage;
        String display;
        String className;
        boolean pipe;
    }

    MachineDumper(WorldServer world, ICommandSender sender, File out, int x, int y, int z, List<Candidate> candidates) {
        this.world = world;
        this.sender = sender;
        this.out = out;
        this.x = x;
        this.y = y;
        this.z = z;
        this.candidates = candidates;
    }

    void start() throws Exception {
        zip = new ZipOutputStream(new FileOutputStream(out));
        world.theChunkProviderServer.loadChunk(x >> 4, z >> 4);
    }

    // ------------------------------------------------------------ candidates

    static List<Candidate> findCandidates(World world, String filter) {
        List<Candidate> out = new ArrayList<>();
        // "pipes": only GregTech's pipes, cables, wires and frames.
        boolean pipesOnly = "pipes".equalsIgnoreCase(filter);
        if (pipesOnly) filter = null;
        Block gtMachines = null;
        try {
            Class<?> api = Class.forName("gregtech.api.GregTechAPI");
            Object[] mtes = (Object[]) api.getField("METATILEENTITIES")
                .get(null);
            gtMachines = (Block) api.getField("sBlockMachines")
                .get(null);
            for (int id = 0; id < mtes.length; id++) {
                Object mte = mtes[id];
                if (mte == null) continue;
                if (mte instanceof IConstructable || mte instanceof IConstructableProvider) continue;
                if (isMultiblockClass(mte.getClass())) continue;
                boolean pipe = hasSuper(mte.getClass(), "MetaPipeEntity");
                if (pipesOnly && !pipe) continue;
                Candidate c = new Candidate();
                c.source = "gregtech";
                c.key = "gregtech:" + id;
                c.mteId = id;
                c.pipe = pipe;
                c.block = gtMachines;
                c.item = Item.getItemFromBlock(gtMachines);
                c.damage = id;
                c.className = mte.getClass()
                    .getName();
                c.display = str(call(mte, "getLocalName"));
                if (matches(c, filter)) out.add(c);
            }
        } catch (ClassNotFoundException e) {
            // No GregTech.
        } catch (Throwable t) {
            t.printStackTrace();
        }

        @SuppressWarnings("unchecked")
        Set<String> names = new TreeSet<>(
            (Set<String>) GameData.getBlockRegistry()
                .getKeys());
        if (pipesOnly) return out;
        for (String name : names) {
            Block block = GameData.getBlockRegistry()
                .getObject(name);
            if (block == null || block == gtMachines || block == Blocks.air) continue;
            Item item = Item.getItemFromBlock(block);
            List<ItemStack> stacks = new ArrayList<>();
            if (item != null) {
                try {
                    List<ItemStack> subs = new ArrayList<>();
                    block.getSubBlocks(item, block.getCreativeTabToDisplayOn(), subs);
                    for (ItemStack s : subs) if (s != null && s.getItem() == item) stacks.add(s);
                } catch (Throwable t) {
                    // Server-only or broken getSubBlocks: fall back to meta 0.
                }
                if (stacks.isEmpty()) stacks.add(new ItemStack(item, 1, 0));
            }
            Set<Integer> seen = new HashSet<>();
            for (ItemStack s : stacks) {
                int damage = s.getItemDamage();
                if (!seen.add(damage)) continue;
                int meta;
                try {
                    meta = item.getMetadata(damage);
                } catch (Throwable t) {
                    meta = damage & 15;
                }
                boolean te;
                try {
                    te = block.hasTileEntity(meta);
                } catch (Throwable t) {
                    te = false;
                }
                if (!te) continue;
                Candidate c = new Candidate();
                c.source = "block";
                c.key = name + "@" + damage;
                c.block = block;
                c.item = item;
                c.damage = damage;
                c.className = block.getClass()
                    .getName();
                try {
                    c.display = s.getDisplayName();
                } catch (Throwable t) {
                    c.display = name;
                }
                if (matches(c, filter)) out.add(c);
            }
        }
        return out;
    }

    private static boolean hasSuper(Class<?> c, String simple) {
        for (; c != null; c = c.getSuperclass()) if (c.getSimpleName()
            .equals(simple)) return true;
        return false;
    }

    private static boolean isMultiblockClass(Class<?> c) {
        for (; c != null; c = c.getSuperclass()) {
            String n = c.getSimpleName()
                .toLowerCase(Locale.ROOT);
            if (n.contains("multiblockbase") || n.contains("multiblock_base")) return true;
        }
        return false;
    }

    private static boolean matches(Candidate c, String filter) {
        if (filter == null || filter.isEmpty()) return true;
        String f = filter.toLowerCase(Locale.ROOT);
        return c.key.toLowerCase(Locale.ROOT)
            .contains(f)
            || (c.display != null && c.display.toLowerCase(Locale.ROOT)
                .contains(f))
            || c.className.toLowerCase(Locale.ROOT)
                .contains(f);
    }

    // ----------------------------------------------------------------- ticks

    boolean tick() {
        long end = System.nanoTime() + BUDGET_NS;
        try {
            while (System.nanoTime() < end) {
                if (index >= candidates.size()) {
                    finish();
                    return false;
                }
                Candidate c = candidates.get(index++);
                if (index % 100 == 0 || index == 1)
                    say(EnumChatFormatting.GRAY + "Machines: " + index + "/" + candidates.size() + " " + c.display);
                Map<String, Object> r;
                try {
                    r = !c.source.equals("gregtech") ? dumpBlock(c) : c.pipe ? dumpGregTechPipe(c) : dumpGregTech(c);
                } catch (Throwable t) {
                    r = base(c);
                    r.put("errors", Arrays.asList(String.valueOf(t)));
                } finally {
                    clear();
                }
                if (r.get("errors") != null && r.get("placements") == null) failed++;
                records.add(r);
            }
        } catch (Throwable t) {
            say(EnumChatFormatting.RED + "Machine dump failed: " + t);
            t.printStackTrace();
            abort();
            return false;
        }
        return true;
    }

    String status() {
        return index + "/" + candidates.size() + " machines, " + failed + " failed";
    }

    void abort() {
        try {
            clear();
        } catch (Throwable ignored) {}
        try {
            if (zip != null) {
                writeIndexes();
                zip.close();
            }
        } catch (Throwable ignored) {}
        zip = null;
    }

    private void finish() throws Exception {
        writeIndexes();
        zip.close();
        zip = null;
        long secs = (System.currentTimeMillis() - started) / 1000;
        say(
            EnumChatFormatting.GREEN + "Wrote "
                + records.size()
                + " machines ("
                + failed
                + " failed) in "
                + secs
                + "s to "
                + out.getAbsolutePath());
    }

    private void writeIndexes() throws Exception {
        Textures.put(zip, "machines.json", GSON.toJson(records));
        textures.write(zip);
    }

    // ------------------------------------------------------------- dumping

    private Map<String, Object> base(Candidate c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", c.key);
        m.put("source", c.source);
        m.put("display", c.display);
        m.put("class", c.className);
        return m;
    }

    private Map<String, Object> dumpGregTech(Candidate c) throws Exception {
        Map<String, Object> m = base(c);
        List<String> errors = new ArrayList<>();
        Class<?> api = Class.forName("gregtech.api.GregTechAPI");
        Object mte = ((Object[]) api.getField("METATILEENTITIES")
            .get(null))[c.mteId];
        m.put("metaName", str(call(mte, "getMetaName")));
        m.put("chain", chain(mte.getClass()));
        Integer tier = tierOf(mte);
        if (tier != null) {
            m.put("tier", tier);
            String vn = voltageName(tier);
            if (vn != null) m.put("tierName", vn);
        }
        Object desc = call(mte, "getDescription");
        if (desc instanceof String[]) {
            String[] d = (String[]) desc;
            m.put("tooltip", Arrays.asList(Arrays.copyOf(d, Math.min(d.length, TOOLTIP_LINES))));
        }
        TileEntity te = place(c, 0, errors);
        if (te != null) {
            try {
                te.getClass()
                    .getMethod("setFrontFacing", ForgeDirection.class)
                    .invoke(te, ForgeDirection.NORTH);
            } catch (Throwable t) {
                errors.add("setFrontFacing: " + t);
            }
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("block", HintRecorder.blockRef(world.getBlock(x, y, z), world.getBlockMetadata(x, y, z)));
            String gt = textures.gtTextureKey(te);
            if (gt != null) p.put("gt", gt);
            else errors.add("no GregTech texture");
            String nbt = nbt(te);
            if (nbt != null) p.put("nbt", nbt);
            Map<String, Object> ps = new LinkedHashMap<>();
            ps.put("north", p);
            m.put("placements", ps);
        }
        if (!errors.isEmpty()) m.put("errors", errors);
        return m;
    }

    /** Pipe kinds by the class they extend, most specific first. */
    private static final String[][] PIPE_KINDS = { { "MTECable", "cable" }, { "MTEFluidPipe", "fluid" },
        { "MTEItemPipe", "item" }, { "MTEFrame", "frame" }, { "MTEPipeLaser", "laser" }, { "MTEPipeData", "data" },
        { "MTEBeamlinePipe", "beamline" }, { "MTEBaseFactoryPipe", "factory" } };

    private Map<String, Object> dumpGregTechPipe(Candidate c) throws Exception {
        Map<String, Object> m = base(c);
        List<String> errors = new ArrayList<>();
        Class<?> api = Class.forName("gregtech.api.GregTechAPI");
        Object mte = ((Object[]) api.getField("METATILEENTITIES")
            .get(null))[c.mteId];
        m.put("metaName", str(call(mte, "getMetaName")));
        m.put("chain", chain(mte.getClass()));
        String kind = "pipe";
        for (String[] k : PIPE_KINDS) if (hasSuper(mte.getClass(), k[0])) {
            kind = k[1];
            break;
        }
        Map<String, Object> pipe = new LinkedHashMap<>();
        pipe.put("kind", kind);
        Object thick = call(mte, "getThickness");
        if (thick instanceof Number) pipe.put("thickness", ((Number) thick).floatValue());
        else errors.add("no thickness");
        pipe.put("stats", stats(mte));
        m.put("pipe", pipe);
        Integer tier = tierOf(mte);
        if (tier != null) {
            m.put("tier", tier);
            String vn = voltageName(tier);
            if (vn != null) m.put("tierName", vn);
        }
        Object desc = call(mte, "getDescription");
        if (desc instanceof String[]) {
            String[] d = (String[]) desc;
            m.put("tooltip", Arrays.asList(Arrays.copyOf(d, Math.min(d.length, TOOLTIP_LINES))));
        }
        TileEntity te = place(c, 0, errors);
        if (te != null) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("block", HintRecorder.blockRef(world.getBlock(x, y, z), world.getBlockMetadata(x, y, z)));
            String closed = textures.gtPipeTextureKey(te, false), open = textures.gtPipeTextureKey(te, true);
            if (closed != null && open != null) {
                p.put("gtClosed", closed);
                p.put("gtOpen", open);
            } else errors.add("no GregTech pipe texture");
            String nbt = nbt(te);
            if (nbt != null) p.put("nbt", nbt);
            Map<String, Object> ps = new LinkedHashMap<>();
            ps.put("north", p);
            m.put("placements", ps);
        }
        if (!errors.isEmpty()) m.put("errors", errors);
        return m;
    }

    /**
     * A pipe's own numbers and flags (capacity, voltage, amperage, loss, gas
     * proof...): the non-static number, boolean and string fields its classes
     * declare below MetaPipeEntity.
     */
    private static Map<String, Object> stats(Object mte) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Class<?> k = mte.getClass(); k != null && !k.getSimpleName()
            .equals("MetaPipeEntity"); k = k.getSuperclass()) {
            for (Field f : k.getDeclaredFields()) {
                if (java.lang.reflect.Modifier.isStatic(f.getModifiers())) continue;
                Class<?> t = f.getType();
                if (!(t.isPrimitive() || t == String.class)) continue;
                try {
                    f.setAccessible(true);
                    Object v = f.get(mte);
                    if (v != null && !out.containsKey(f.getName())) out.put(f.getName(), v);
                } catch (Throwable ignored) {}
            }
        }
        return out;
    }

    private Map<String, Object> dumpBlock(Candidate c) {
        Map<String, Object> m = base(c);
        List<String> errors = new ArrayList<>();
        Map<String, Object> ps = new LinkedHashMap<>();
        Map<String, Object> render = null;
        for (int s = 0; s < 4; s++) {
            TileEntity te = place(c, s, errors);
            Block b = world.getBlock(x, y, z);
            if (b == null || b == Blocks.air) {
                clear();
                continue;
            }
            int meta = world.getBlockMetadata(x, y, z);
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("block", HintRecorder.blockRef(b, meta));
            p.put("icons", textures.worldIcons(b, world, x, y, z));
            if (te != null) {
                String nbt = nbt(te);
                if (nbt != null) p.put("nbt", nbt);
            }
            try {
                b.setBlockBoundsBasedOnState(world, x, y, z);
                p.put(
                    "bounds",
                    new double[] { b.getBlockBoundsMinX(), b.getBlockBoundsMinY(), b.getBlockBoundsMinZ(),
                        b.getBlockBoundsMaxX(), b.getBlockBoundsMaxY(), b.getBlockBoundsMaxZ() });
            } catch (Throwable ignored) {}
            // Anything else the placement put down (door tops, beds,
            // two-block machines), relative to the block.
            List<String> extra = new ArrayList<>();
            for (int dy = -1; dy <= 2; dy++) for (int dz = -2; dz <= 2; dz++) for (int dx = -2; dx <= 2; dx++) {
                if (dx == 0 && dy == 0 && dz == 0) continue;
                if (dy == -1 && dx == 0 && dz == 0) continue; // the floor
                Block o = world.getBlock(x + dx, y + dy, z + dz);
                if (o == null || o == Blocks.air || (dy == -1 && o == Blocks.stone)) continue;
                extra.add(
                    dx + ","
                        + dy
                        + ","
                        + dz
                        + "="
                        + HintRecorder.blockRef(o, world.getBlockMetadata(x + dx, y + dy, z + dz)));
            }
            if (!extra.isEmpty()) p.put("extra", extra);
            ps.put(SIDES[s], p);
            if (render == null) render = render(b, te);
            clear();
        }
        if (!ps.isEmpty()) m.put("placements", ps);
        else errors.add("would not place");
        if (render != null) m.put("render", render);
        if (!errors.isEmpty()) m.put("errors", errors.size() > 4 ? errors.subList(0, 4) : errors);
        return m;
    }

    /** How the client draws it: block renderer id, a tile entity renderer, and the cube flags. */
    private Map<String, Object> render(Block b, TileEntity te) {
        Map<String, Object> r = new LinkedHashMap<>();
        try {
            r.put("type", b.getRenderType());
        } catch (Throwable ignored) {}
        try {
            r.put("opaque", b.isOpaqueCube());
            r.put("normal", b.renderAsNormalBlock());
        } catch (Throwable ignored) {}
        try {
            r.put("light", b.getLightValue());
        } catch (Throwable ignored) {}
        if (te != null) {
            try {
                boolean tesr = net.minecraft.client.renderer.tileentity.TileEntityRendererDispatcher.instance
                    .getSpecialRenderer(te) != null;
                r.put("tesr", tesr);
            } catch (Throwable ignored) {}
            r.put(
                "tile",
                te.getClass()
                    .getName());
        }
        return r;
    }

    /**
     * Puts the candidate down by a fake player standing on side {@code s}
     * (north, east, south, west), looking at the spot and clicking the floor
     * under it, the way a player places a machine. Falls back to setBlock.
     */
    private TileEntity place(Candidate c, int s, List<String> errors) {
        clear();
        world.setBlock(x, y - 1, z, Blocks.stone, 0, 2);
        ItemStack stack = c.item == null ? null : new ItemStack(c.item, 1, c.damage);
        boolean placed = false;
        if (stack != null) {
            try {
                EntityPlayer p = FakePlayerFactory.getMinecraft(world);
                double px = x + 0.5 + OFFSET[s][0] * 2.5, pz = z + 0.5 + OFFSET[s][1] * 2.5;
                p.setLocationAndAngles(px, y, pz, YAW[s], 0f);
                p.rotationYawHead = YAW[s];
                p.prevRotationYaw = YAW[s];
                p.inventory.currentItem = 0;
                p.inventory.mainInventory[0] = stack;
                placed = stack.getItem()
                    .onItemUse(stack, p, world, x, y - 1, z, 1, 0.5f, 1f, 0.5f);
                p.inventory.mainInventory[0] = null;
            } catch (Throwable t) {
                errors.add(SIDES[s] + " onItemUse: " + t);
            }
        }
        if (!placed || world.getBlock(x, y, z) != c.block) {
            if (world.getBlock(x, y, z) == Blocks.air) {
                int meta = c.damage;
                try {
                    if (c.item != null) meta = c.item.getMetadata(c.damage);
                } catch (Throwable ignored) {}
                try {
                    world.setBlock(x, y, z, c.block, meta & 15, 3);
                } catch (Throwable t) {
                    errors.add(SIDES[s] + " setBlock: " + t);
                }
            }
        }
        if (world.getBlock(x, y, z) != c.block) {
            errors.add(SIDES[s] + ": block did not stay in the world");
            return null;
        }
        return world.getTileEntity(x, y, z);
    }

    /** Empties the work area (and the floor) and removes dropped items. */
    private void clear() {
        for (int dy = -1; dy <= 3; dy++) for (int dz = -3; dz <= 3; dz++) for (int dx = -3; dx <= 3; dx++) {
            int bx = x + dx, by = y + dy, bz = z + dz;
            if (world.getBlock(bx, by, bz) == Blocks.air) continue;
            try {
                world.removeTileEntity(bx, by, bz);
            } catch (Throwable ignored) {}
            world.setBlock(bx, by, bz, Blocks.air, 0, 2);
        }
        try {
            @SuppressWarnings("unchecked")
            List<EntityItem> list = world.getEntitiesWithinAABB(
                EntityItem.class,
                AxisAlignedBB.getBoundingBox(x - 4, y - 2, z - 4, x + 5, y + 5, z + 5));
            for (EntityItem e : list) e.setDead();
        } catch (Throwable ignored) {}
    }

    // -------------------------------------------------------------- helpers

    private static List<String> chain(Class<?> c) {
        List<String> out = new ArrayList<>();
        for (; c != null && c != Object.class; c = c.getSuperclass()) out.add(c.getSimpleName());
        return out;
    }

    private static Integer tierOf(Object mte) {
        for (Class<?> k = mte.getClass(); k != null; k = k.getSuperclass()) {
            try {
                Field f = k.getDeclaredField("mTier");
                f.setAccessible(true);
                Object v = f.get(mte);
                if (v instanceof Number) return ((Number) v).intValue();
            } catch (NoSuchFieldException ignored) {} catch (Throwable t) {
                return null;
            }
        }
        return null;
    }

    private static String voltageName(int tier) {
        try {
            String[] vn = (String[]) Class.forName("gregtech.api.enums.GTValues")
                .getField("VN")
                .get(null);
            return tier >= 0 && tier < vn.length ? vn[tier] : null;
        } catch (Throwable t) {
            return null;
        }
    }

    private static String nbt(TileEntity t) {
        try {
            NBTTagCompound tag = new NBTTagCompound();
            t.writeToNBT(tag);
            tag.removeTag("x");
            tag.removeTag("y");
            tag.removeTag("z");
            String s = tag.toString();
            return s.length() > NBT_LIMIT ? null : s;
        } catch (Throwable e) {
            return null;
        }
    }

    private static Object call(Object o, String method) {
        try {
            return o.getClass()
                .getMethod(method)
                .invoke(o);
        } catch (Throwable t) {
            return null;
        }
    }

    private static String str(Object o) {
        return o == null ? null : o.toString();
    }

    private void say(String msg) {
        try {
            sender.addChatMessage(new ChatComponentText(msg));
        } catch (Throwable ignored) {}
    }
}
