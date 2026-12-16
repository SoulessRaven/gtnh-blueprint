package com.philipxjm.blueprintdump;

import java.io.File;
import java.io.FileOutputStream;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import net.minecraft.block.Block;
import net.minecraft.command.ICommandSender;
import net.minecraft.entity.item.EntityItem;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.init.Blocks;
import net.minecraft.item.Item;
import net.minecraft.item.ItemBlock;
import net.minecraft.item.ItemStack;
import net.minecraft.nbt.NBTTagCompound;
import net.minecraft.tileentity.TileEntity;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.EnumChatFormatting;
import net.minecraft.world.World;
import net.minecraft.world.WorldServer;
import net.minecraft.world.chunk.Chunk;
import net.minecraftforge.common.util.FakePlayerFactory;
import net.minecraftforge.common.util.ForgeDirection;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.gtnewhorizon.structurelib.StructureLibAPI;
import com.gtnewhorizon.structurelib.alignment.IAlignment;
import com.gtnewhorizon.structurelib.alignment.IAlignmentProvider;
import com.gtnewhorizon.structurelib.alignment.constructable.IConstructable;
import com.gtnewhorizon.structurelib.alignment.constructable.IConstructableProvider;
import com.gtnewhorizon.structurelib.alignment.constructable.IMultiblockInfoContainer;
import com.gtnewhorizon.structurelib.alignment.enumerable.ExtendedFacing;
import com.gtnewhorizon.structurelib.event.BlockChangeListener;
import com.gtnewhorizon.structurelib.event.BlockChangeNotifier;

import cpw.mods.fml.common.registry.GameData;
import cpw.mods.fml.relauncher.ReflectionHelper;

/**
 * Builds every StructureLib multiblock in the world, one at a time, and
 * writes what it built to {@code blueprint-multiblocks.zip}.
 *
 * <p>
 * For each controller:
 * <ol>
 * <li>Place the controller, facing north, at a spot far from the player.</li>
 * <li>Hint passes ({@code construct(trigger, true)}, nothing placed): the
 * trigger stack size 1..64, then each channel the machine reads ("length",
 * "height", "coil"...) on its own over 1..64, then every combination of the
 * channels that change the machine's shape. Every distinct hint layout is one
 * variant.</li>
 * <li>One build pass per variant ({@code construct(trigger, false)}, the
 * creative auto-place), recording every block it sets, then putting the old
 * blocks back.</li>
 * </ol>
 * The work is spread over server ticks so the game keeps running.
 */
public class MultiblockDumper {

    static final int MAX_STACK = 64;
    static final int MAX_CHANNEL = 64;
    static final int MAX_COMBOS = 4096;
    static final int MAX_BUILDS = 1024;
    static final int NBT_LIMIT = 8192;
    /** Per machine, so one enormous machine cannot exhaust the heap. */
    static final long MAX_OUTPUT_CHARS = 150_000_000L;
    static final long BUDGET_NS = 40_000_000L;

    static MultiblockDumper current;

    private static final Gson GSON = new GsonBuilder().disableHtmlEscaping()
        .create();

    // ---------------------------------------------------------------- setup

    final WorldServer world;
    final ICommandSender sender;
    final File out;
    final int ox, oz;
    final List<Candidate> candidates;
    final long started = System.currentTimeMillis();

    private ZipOutputStream zip;
    private HintRecorder hints;
    private int index;
    private MachineJob job;
    private final List<Map<String, Object>> summary = new ArrayList<>();
    private final Textures textures = new Textures();
    private int variantsTotal, failed;

    static class Candidate {

        String key; // gregtech:<mID> or registry@meta
        String source; // gregtech or block
        int mteId = -1;
        Block block;
        int meta;
        String className;
        String metaName;
        String display;
        String[] tooltip;
        boolean constructable;
    }

    MultiblockDumper(WorldServer world, ICommandSender sender, File out, int ox, int oz, List<Candidate> candidates) {
        this.world = world;
        this.sender = sender;
        this.out = out;
        this.ox = ox;
        this.oz = oz;
        this.candidates = candidates;
    }

    void start() throws Exception {
        zip = new ZipOutputStream(new FileOutputStream(out));
        hints = HintRecorder.install();
        ChangeLog.install();
    }

    /** Every multiblock controller in the game. */
    static List<Candidate> findCandidates(World world, String filter) {
        List<Candidate> out = new ArrayList<>();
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
                boolean constructable = mte instanceof IConstructable;
                if (!constructable && !isMultiblockClass(mte.getClass())) continue;
                Candidate c = new Candidate();
                c.source = "gregtech";
                c.key = "gregtech:" + id;
                c.mteId = id;
                c.block = gtMachines;
                c.className = mte.getClass()
                    .getName();
                c.metaName = (String) call(mte, "getMetaName");
                c.display = (String) call(mte, "getLocalName");
                Object desc = call(mte, "getDescription");
                c.tooltip = desc instanceof String[] ? (String[]) desc : null;
                c.constructable = constructable;
                if (matches(c, filter)) out.add(c);
            }
        } catch (ClassNotFoundException e) {
            // No GregTech: fine, only the block scan below.
        } catch (Throwable t) {
            t.printStackTrace();
        }

        // Blocks from any mod whose tile entity StructureLib can build.
        @SuppressWarnings("unchecked")
        Set<String> names = new TreeSet<>(
            (Set<String>) GameData.getBlockRegistry()
                .getKeys());
        for (String name : names) {
            Block block = GameData.getBlockRegistry()
                .getObject(name);
            if (block == null || block == gtMachines) continue;
            Set<Class<?>> seen = new HashSet<>();
            for (int meta = 0; meta < 16; meta++) {
                TileEntity te;
                try {
                    if (!block.hasTileEntity(meta)) continue;
                    te = block.createTileEntity(world, meta);
                } catch (Throwable t) {
                    continue;
                }
                if (te == null || !seen.add(te.getClass())) continue;
                boolean ok = te instanceof IConstructableProvider || te instanceof IConstructable
                    || IMultiblockInfoContainer.contains(te.getClass());
                if (!ok) continue;
                Candidate c = new Candidate();
                c.source = "block";
                c.key = name + "@" + meta;
                c.block = block;
                c.meta = meta;
                c.className = te.getClass()
                    .getName();
                try {
                    c.display = new ItemStack(block, 1, meta).getDisplayName();
                } catch (Throwable t) {
                    c.display = name;
                }
                c.metaName = name;
                c.constructable = true;
                if (matches(c, filter)) out.add(c);
            }
        }
        return out;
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
            || (c.metaName != null && c.metaName.toLowerCase(Locale.ROOT)
                .contains(f))
            || c.className.toLowerCase(Locale.ROOT)
                .contains(f);
    }

    // ----------------------------------------------------------------- ticks

    /** Runs a slice of the dump. Returns false once it is finished. */
    boolean tick() {
        long end = System.nanoTime() + BUDGET_NS;
        try {
            while (System.nanoTime() < end) {
                if (job == null) {
                    if (index >= candidates.size()) {
                        finish();
                        return false;
                    }
                    job = new MachineJob(candidates.get(index++));
                    if (index % 10 == 0 || index == 1) say(
                        EnumChatFormatting.GRAY + "Multiblocks: "
                            + index
                            + "/"
                            + candidates.size()
                            + " "
                            + job.c.display);
                }
                if (!job.step()) {
                    job.releaseChunks();
                    writeMachine(job);
                    job = null;
                }
            }
        } catch (OutOfMemoryError oom) {
            // One machine too big for the heap: drop everything it holds,
            // note it, and go on with the next one.
            MachineJob dead = job;
            job = null;
            if (dead != null) {
                try {
                    dead.cleanup();
                    dead.releaseChunks();
                } catch (Throwable ignored) {}
                Map<String, Object> s = new LinkedHashMap<>();
                s.put("key", dead.c.key);
                s.put("display", dead.c.display);
                s.put("class", dead.c.className);
                s.put("variants", 0);
                s.put("errors", Collections.singletonList("out of memory"));
                summary.add(s);
                failed++;
                say(EnumChatFormatting.RED + "Out of memory on " + dead.c.display + "; skipped it.");
            }
            System.gc();
            return true;
        } catch (Throwable t) {
            say(EnumChatFormatting.RED + "Multiblock dump failed: " + t);
            t.printStackTrace();
            abort();
            return false;
        }
        return true;
    }

    void abort() {
        if (job != null) {
            job.cleanup();
            job.releaseChunks();
        }
        HintRecorder.uninstall();
        ChangeLog.active = false;
        try {
            // Partial, but every machine in it is complete: write the indexes
            // and textures too so the zip can be used.
            if (zip != null) writeIndexes();
        } catch (Throwable ignored) {}
        try {
            if (zip != null) zip.close();
        } catch (Throwable ignored) {}
        zip = null;
    }

    String status() {
        return index + "/"
            + candidates.size()
            + " machines, "
            + variantsTotal
            + " variants, "
            + failed
            + " failed"
            + (job == null ? "" : ", now: " + job.c.display + " (" + job.status() + ")");
    }

    private void finish() throws Exception {
        HintRecorder.uninstall();
        ChangeLog.active = false;
        writeIndexes();
        zip.close();
        zip = null;
        long secs = (System.currentTimeMillis() - started) / 1000;
        say(
            EnumChatFormatting.GREEN + "Wrote "
                + summary.size()
                + " multiblocks ("
                + variantsTotal
                + " variants, "
                + failed
                + " failed) in "
                + secs
                + "s to "
                + out.getAbsolutePath());
    }

    private void writeIndexes() throws Exception {
        put("multiblocks.json", GSON.toJson(summary));
        textures.write(zip);
    }

    private void say(String msg) {
        try {
            sender.addChatMessage(new ChatComponentText(msg));
        } catch (Throwable ignored) {}
    }

    private void put(String name, String text) throws Exception {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(text.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    // ------------------------------------------------------------- one machine

    /** Trigger settings: stack size plus channel values. */
    static class Settings {

        final int stack;
        final TreeMap<String, Integer> channels;

        Settings(int stack, TreeMap<String, Integer> channels) {
            this.stack = stack;
            this.channels = channels;
        }

        String key() {
            return stack + (channels.isEmpty() ? "" : channels.toString());
        }

        Map<String, Object> json() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("stack", stack);
            if (!channels.isEmpty()) m.put("channels", channels);
            return m;
        }
    }

    static class Variant {

        String sig, geom;
        final List<Settings> settings = new ArrayList<>();
        int minX, maxX, minY, maxY, minZ, maxZ;
        /**
         * The variant as JSON, written as soon as it is built. Hint maps and
         * block maps are not kept: a huge machine with dozens of sizes would
         * not fit in memory.
         */
        String built;
    }

    static class Base {

        final int id;
        final TreeMap<Long, String> blocks;
        final Map<String, String> nbts, textures;

        Base(int id, TreeMap<Long, String> blocks, Map<String, String> nbts, Map<String, String> textures) {
            this.id = id;
            this.blocks = blocks;
            this.nbts = nbts;
            this.textures = textures;
        }
    }

    class MachineJob {

        final Candidate c;
        final List<String> errors = new ArrayList<>();
        final Set<String> channels = new TreeSet<>();
        final Set<String> swept = new HashSet<>();
        final Set<String> tried = new HashSet<>();
        final Deque<Settings> queue = new ArrayDeque<>();
        final Map<String, Variant> variants = new LinkedHashMap<>();
        /** Channel -> geometry signature -> first value that gave it. */
        final Map<String, Map<String, Integer>> channelShapes = new TreeMap<>();
        final List<Variant> toBuild = new ArrayList<>();
        /** Variants written in full, which later same-shape variants refer to. */
        final List<Base> bases = new ArrayList<>();
        String basesGeom;
        long outputChars;
        int phase; // 0 place, 1 hint, 2 build, 3 done
        int buildIndex, hintPasses, rounds;
        boolean productQueued, truncated;
        TileEntity te;
        IConstructable con;
        final Set<Long> loadedChunks = new HashSet<>();
        int cx, cy, cz;
        String facing;
        Map<String, Object> controller;

        MachineJob(Candidate c) {
            this.c = c;
        }

        String status() {
            return phase == 1 ? hintPasses + " hint passes, " + variants.size() + " layouts"
                : phase == 2 ? "building " + buildIndex + "/" + toBuild.size() : "phase " + phase;
        }

        /** Does one unit of work. Returns false when the machine is done. */
        boolean step() {
            try {
                switch (phase) {
                    case 0:
                        if (!c.constructable) {
                            errors.add("not buildable by StructureLib (no IConstructable)");
                            phase = 3;
                            return false;
                        }
                        cx = ox;
                        cy = 128;
                        cz = oz;
                        if (!placeController()) {
                            phase = 3;
                            return false;
                        }
                        controller = snapshotController();
                        for (int s = 1; s <= MAX_STACK; s++) queue.add(new Settings(s, new TreeMap<>()));
                        phase = 1;
                        return true;
                    case 1:
                        if (queue.isEmpty() && !planMore()) {
                            removeController();
                            // Same shapes next to each other, so only one shape's
                            // blocks are held for the swap comparison at a time.
                            Map<String, List<Variant>> byGeom = new LinkedHashMap<>();
                            for (Variant v : variants.values()) byGeom.computeIfAbsent(v.geom, k -> new ArrayList<>())
                                .add(v);
                            for (List<Variant> group : byGeom.values()) toBuild.addAll(group);
                            if (toBuild.size() > MAX_BUILDS) {
                                truncated = true;
                                errors
                                    .add("only the first " + MAX_BUILDS + " of " + toBuild.size() + " variants built");
                                toBuild.subList(MAX_BUILDS, toBuild.size())
                                    .clear();
                            }
                            phase = 2;
                            return true;
                        }
                        Settings s = queue.poll();
                        if (s != null && tried.add(s.key())) hintPass(s);
                        return true;
                    case 2:
                        if (buildIndex >= toBuild.size()) {
                            phase = 3;
                            return false;
                        }
                        build(toBuild.get(buildIndex++));
                        return true;
                    default:
                        return false;
                }
            } catch (Throwable t) {
                errors.add("phase " + phase + ": " + t);
                t.printStackTrace();
                cleanup();
                phase = 3;
                return false;
            }
        }

        /**
         * Queues the next round of hint passes once the queue runs dry:
         * single-channel sweeps for channels not yet swept, then the
         * combinations of the channels that change the shape.
         */
        private boolean planMore() {
            if (++rounds > 6) return false;
            boolean added = false;
            for (String ch : channels) {
                if (!swept.add(ch)) continue;
                for (int v = 1; v <= MAX_CHANNEL; v++) {
                    TreeMap<String, Integer> m = new TreeMap<>();
                    m.put(ch, v);
                    queue.add(new Settings(1, m));
                }
                added = true;
            }
            if (added) return true;
            if (productQueued) return false;
            productQueued = true;
            List<String> shapeChannels = new ArrayList<>();
            List<List<Integer>> values = new ArrayList<>();
            for (Map.Entry<String, Map<String, Integer>> e : channelShapes.entrySet()) {
                if (e.getValue()
                    .size() < 2) continue;
                shapeChannels.add(e.getKey());
                List<Integer> vs = new ArrayList<>(
                    e.getValue()
                        .values());
                Collections.sort(vs);
                values.add(vs);
            }
            if (shapeChannels.size() < 2) return false;
            long combos = 1;
            for (List<Integer> vs : values) combos *= vs.size();
            if (combos > MAX_COMBOS) {
                truncated = true;
                errors.add(
                    "shape channels " + shapeChannels
                        + " have "
                        + combos
                        + " combinations; only the first "
                        + MAX_COMBOS
                        + " were tried");
            }
            int[] idx = new int[values.size()];
            int n = 0;
            while (n < MAX_COMBOS) {
                TreeMap<String, Integer> m = new TreeMap<>();
                for (int i = 0; i < idx.length; i++) m.put(
                    shapeChannels.get(i),
                    values.get(i)
                        .get(idx[i]));
                queue.add(new Settings(1, m));
                n++;
                int i = 0;
                while (i < idx.length && ++idx[i] == values.get(i)
                    .size()) {
                    idx[i] = 0;
                    i++;
                }
                if (i == idx.length) break;
            }
            return true;
        }

        private ItemStack trigger(Settings s, Set<String> seen) {
            ItemStack t = new ItemStack(StructureLibAPI.getDefaultHologramItem(), s.stack);
            NBTTagCompound root = new NBTTagCompound();
            ChannelRecorder ch = new ChannelRecorder(seen);
            for (Map.Entry<String, Integer> e : s.channels.entrySet()) ch.setInteger(e.getKey(), e.getValue());
            root.setTag("channels", ch);
            t.setTagCompound(root);
            return t;
        }

        private void hintPass(Settings s) {
            hintPasses++;
            Set<String> seen = new TreeSet<>();
            TreeMap<Long, String> rel = collectHints(s, seen);
            if (rel == null) return;
            // StructureLib's own error-display channel is not a size or tier.
            seen.remove(StructureLibAPI.CHANNEL_SHOW_ERROR);
            channels.addAll(seen);

            int minX = 0, maxX = 0, minY = 0, maxY = 0, minZ = 0, maxZ = 0;
            for (long k : rel.keySet()) {
                int dx = HintRecorder.keyX(k), dy = HintRecorder.keyY(k), dz = HintRecorder.keyZ(k);
                minX = Math.min(minX, dx);
                maxX = Math.max(maxX, dx);
                minY = Math.min(minY, dy);
                maxY = Math.max(maxY, dy);
                minZ = Math.min(minZ, dz);
                maxZ = Math.max(maxZ, dz);
            }
            String sig, g;
            {
                MessageDigest full = sha1Digest(), geom = sha1Digest();
                for (Map.Entry<Long, String> e : rel.entrySet()) {
                    byte[] k = Long.toString(e.getKey())
                        .getBytes(StandardCharsets.UTF_8);
                    full.update(k);
                    full.update((byte) '=');
                    full.update(
                        e.getValue()
                            .getBytes(StandardCharsets.UTF_8));
                    full.update((byte) ';');
                    geom.update(k);
                    geom.update((byte) ';');
                }
                sig = hex(full.digest());
                g = hex(geom.digest());
            }
            rel = null;
            if (s.channels.size() == 1 && s.stack == 1) {
                Map.Entry<String, Integer> only = s.channels.firstEntry();
                channelShapes.computeIfAbsent(only.getKey(), k -> new LinkedHashMap<>())
                    .putIfAbsent(g, only.getValue());
            }
            Variant v = variants.get(sig);
            if (v == null) {
                v = new Variant();
                v.sig = sig;
                v.geom = g;
                v.minX = minX;
                v.maxX = maxX;
                v.minY = minY;
                v.maxY = maxY;
                v.minZ = minZ;
                v.maxZ = maxZ;
                variants.put(sig, v);
            }
            if (v.settings.size() < 64) v.settings.add(s);
        }

        /** One hint pass; hints keyed by position relative to the controller, or null if it failed. */
        private TreeMap<Long, String> collectHints(Settings s, Set<String> seen) {
            Map<Long, String> abs = new LinkedHashMap<>();
            hints.begin(world, abs);
            // StructureLib only hints in a client world
            // (IStructureDefinition.iterate: !isRemote && hintsOnly -> return).
            // Hint passes place nothing, and only this thread touches the
            // world meanwhile, so it is marked client-side just for the pass.
            boolean wasRemote = world.isRemote;
            try {
                setRemote(true);
                con.construct(trigger(s, seen), true);
            } catch (Throwable t) {
                if (t instanceof OutOfMemoryError) throw (OutOfMemoryError) t;
                if (errors.size() < 20) errors.add("hint " + s.key() + ": " + t);
                return null;
            } finally {
                setRemote(wasRemote);
                hints.end();
            }
            TreeMap<Long, String> rel = new TreeMap<>();
            for (Map.Entry<Long, String> e : abs.entrySet()) {
                long k = e.getKey();
                rel.put(
                    HintRecorder.key(HintRecorder.keyX(k) - cx, HintRecorder.keyY(k) - cy, HintRecorder.keyZ(k) - cz),
                    e.getValue());
            }
            return rel;
        }

        // ------------------------------------------------------------ world

        private boolean placeController() {
            if (!placeAt(cx, cy, cz)) return false;
            return true;
        }

        private boolean placeAt(int x, int y, int z) {
            loadChunks(x, z, x, z);
            clearDrops(x - 2, y - 2, z - 2, x + 2, y + 2, z + 2);
            ItemStack stack = new ItemStack(c.block, 1, c.source.equals("gregtech") ? c.mteId : c.meta);
            Item item = stack.getItem();
            boolean placed = false;
            try {
                if (item instanceof ItemBlock) {
                    EntityPlayer p = FakePlayerFactory.getMinecraft(world);
                    p.setPosition(x + 0.5, y, z - 3.5); // north of the block, looking south at it
                    p.rotationYaw = 0;
                    placed = ((ItemBlock) item).placeBlockAt(
                        stack,
                        p,
                        world,
                        x,
                        y,
                        z,
                        2,
                        0.5f,
                        0.5f,
                        0f,
                        item.getMetadata(stack.getItemDamage()));
                }
            } catch (Throwable t) {
                errors.add("placeBlockAt: " + t);
            }
            if (!placed) placed = world.setBlock(x, y, z, c.block, c.meta, 3);
            if (world.getBlock(x, y, z) != c.block) {
                errors.add("controller block did not stay in the world at " + x + "," + y + "," + z);
                return false;
            }
            te = world.getTileEntity(x, y, z);
            if (te == null) {
                errors.add("no tile entity after placing the controller");
                return false;
            }
            cx = x;
            cy = y;
            cz = z;
            ExtendedFacing want = ExtendedFacing.of(ForgeDirection.NORTH);
            IAlignment al = null;
            if (te instanceof IAlignmentProvider) al = ((IAlignmentProvider) te).getAlignment();
            if (te instanceof IConstructableProvider) con = ((IConstructableProvider) te).getConstructable();
            else if (te instanceof IConstructable) con = (IConstructable) te;
            if (al == null && con instanceof IAlignment) al = (IAlignment) con;
            ExtendedFacing f = want;
            if (al != null) {
                try {
                    if (al.isNewExtendedFacingValid(want)) al.setExtendedFacing(want);
                } catch (Throwable t) {
                    errors.add("set facing: " + t);
                }
                f = al.getExtendedFacing();
            } else {
                try {
                    te.getClass()
                        .getMethod("setFrontFacing", ForgeDirection.class)
                        .invoke(te, ForgeDirection.NORTH);
                } catch (Throwable ignored) {}
            }
            if (con == null && IMultiblockInfoContainer.contains(te.getClass())) {
                con = IMultiblockInfoContainer.get(te.getClass())
                    .toConstructable(te, f);
            }
            if (con == null) {
                errors.add(
                    "tile entity " + te.getClass()
                        .getName() + " gives no IConstructable");
                return false;
            }
            facing = f.name();
            return true;
        }

        private Map<String, Object> snapshotController() {
            Map<String, Object> m = new LinkedHashMap<>();
            Block b = world.getBlock(cx, cy, cz);
            int meta = world.getBlockMetadata(cx, cy, cz);
            m.put("block", HintRecorder.blockRef(b, meta));
            m.put("facing", facing);
            m.put("nbt", nbt(te));
            String tex = textures.gtTextureKey(te);
            if (tex != null) m.put("gtTexture", tex);
            textures.noteIcons(b, meta);
            try {
                String[] desc = con.getStructureDescription(trigger(new Settings(1, new TreeMap<>()), new HashSet<>()));
                if (desc != null) m.put("structureDescription", desc);
            } catch (Throwable ignored) {}
            return m;
        }

        private void loadChunks(int x0, int z0, int x1, int z1) {
            for (int cxk = x0 >> 4; cxk <= x1 >> 4; cxk++) for (int czk = z0 >> 4; czk <= z1 >> 4; czk++) {
                if (loadedChunks.add(HintRecorder.key(cxk, 0, czk))) world.theChunkProviderServer.loadChunk(cxk, czk);
            }
        }

        /** Lets the chunks this machine loaded unload again. */
        void releaseChunks() {
            for (long k : loadedChunks)
                world.theChunkProviderServer.unloadChunksIfNotNearSpawn(HintRecorder.keyX(k), HintRecorder.keyZ(k));
            loadedChunks.clear();
        }

        private void removeController() {
            if (te != null) {
                world.setBlock(cx, cy, cz, Blocks.air, 0, 2);
                world.removeTileEntity(cx, cy, cz);
            }
            te = null;
            con = null;
        }

        void cleanup() {
            ChangeLog.active = false;
            hints.end();
            removeController();
        }

        private void build(Variant v) {
            // Keep the whole machine inside the world's height.
            // Taller than the world: cannot be built, so it is recorded from
            // the hologram instead (every hinted block, first option).
            boolean tooTall = v.maxY - v.minY > 251;
            int y = 128;
            if (!tooTall) {
                if (y + v.minY < 2) y = 2 - v.minY;
                if (y + v.maxY > 253) y = 253 - v.maxY;
                // GTNH does not load chunks on demand: World.setBlock in an
                // unloaded chunk writes to an empty placeholder and returns true.
                loadChunks(ox + v.minX - 4, oz + v.minZ - 4, ox + v.maxX + 4, oz + v.maxZ + 4);
            }
            if (!placeAt(ox, y, oz)) return;
            Settings s = v.settings.get(0);
            TreeMap<Long, String> hintMap = collectHints(s, new HashSet<>());
            if (hintMap == null) hintMap = new TreeMap<>();
            if (!v.geom.equals(basesGeom)) {
                bases.clear();
                basesGeom = v.geom;
            }

            if (tooTall) {
                ChangeLog.reset();
                errors.add(
                    "variant " + s.key()
                        + " is "
                        + (v.maxY - v.minY + 1)
                        + " blocks tall, taller than the world: recorded from the hologram, not built");
            } else {
                ChangeLog.begin(world);
                try {
                    con.construct(trigger(s, new HashSet<>()), false);
                } catch (Throwable t) {
                    if (t instanceof OutOfMemoryError) throw (OutOfMemoryError) t;
                    errors.add("build " + s.key() + ": " + t);
                } finally {
                    ChangeLog.active = false;
                }
            }

            // What is there now, at every position the build touched.
            TreeMap<Long, String> blocks = new TreeMap<>();
            Map<String, String> nbts = new TreeMap<>();
            Map<String, String> textures = new TreeMap<>();
            int minX = 0, minY = 0, minZ = 0, maxX = 0, maxY = 0, maxZ = 0;
            List<Long> touched = new ArrayList<>(ChangeLog.changed);
            for (long k : touched) {
                int x = HintRecorder.keyX(k), yy = HintRecorder.keyY(k), z = HintRecorder.keyZ(k);
                if (x == cx && yy == cy && z == cz) continue;
                Block b = world.getBlock(x, yy, z);
                if (b == null || b.isAir(world, x, yy, z)) continue;
                int meta = world.getBlockMetadata(x, yy, z);
                int dx = x - cx, dy = yy - cy, dz = z - cz;
                blocks.put(HintRecorder.key(dx, dy, dz), HintRecorder.blockRef(b, meta));
                MultiblockDumper.this.textures.noteIcons(b, meta);
                TileEntity t = world.getTileEntity(x, yy, z);
                if (t != null) {
                    String pos = dx + "," + dy + "," + dz;
                    String n = nbt(t);
                    if (n != null) nbts.put(pos, n);
                    String tex = MultiblockDumper.this.textures.gtTextureKey(t);
                    if (tex != null) textures.put(pos, tex);
                }
                minX = Math.min(minX, dx);
                minY = Math.min(minY, dy);
                minZ = Math.min(minZ, dz);
                maxX = Math.max(maxX, dx);
                maxY = Math.max(maxY, dy);
                maxZ = Math.max(maxZ, dz);
            }
            if (tooTall) {
                for (Map.Entry<Long, String> e : hintMap.entrySet()) {
                    String ref = e.getValue()
                        .split("\\|")[0];
                    int hash = ref.indexOf('#');
                    if (hash >= 0) ref = ref.substring(0, hash);
                    if (ref.startsWith("icons:") || ref.startsWith("structurelib:")) continue;
                    blocks.put(e.getKey(), ref);
                }
            }
            for (long k : hintMap.keySet()) {
                int dx = HintRecorder.keyX(k), dy = HintRecorder.keyY(k), dz = HintRecorder.keyZ(k);
                minX = Math.min(minX, dx);
                minY = Math.min(minY, dy);
                minZ = Math.min(minZ, dz);
                maxX = Math.max(maxX, dx);
                maxY = Math.max(maxY, dy);
                maxZ = Math.max(maxZ, dz);
            }

            // Put the world back.
            for (int i = touched.size() - 1; i >= 0; i--) {
                long k = touched.get(i);
                int x = HintRecorder.keyX(k), yy = HintRecorder.keyY(k), z = HintRecorder.keyZ(k);
                world.removeTileEntity(x, yy, z);
                world.setBlock(x, yy, z, Blocks.air, 0, 2);
            }
            ChangeLog.Change[] olds = ChangeLog.originals.values()
                .toArray(new ChangeLog.Change[0]);
            for (ChangeLog.Change o : olds) {
                if (o.block != null && o.block != Blocks.air) world.setBlock(o.x, o.y, o.z, o.block, o.meta, 2);
            }
            removeController();
            clearDrops(cx + minX - 2, cy + minY - 2, cz + minZ - 2, cx + maxX + 2, cy + maxY + 2, cz + maxZ + 2);
            ChangeLog.reset();

            int variantId = buildIndex - 1;
            List<Map<String, Object>> st = new ArrayList<>();
            for (Settings s2 : v.settings) st.add(s2.json());

            // Same positions as a variant already written in full, with each
            // of its blocks swapped for exactly one other (a coil or glass
            // tier)? Then store only the swaps.
            for (Base b : bases) {
                if (!b.blocks.keySet()
                    .equals(blocks.keySet())) continue;
                Map<String, String> swap = new TreeMap<>();
                boolean ok = true;
                for (Map.Entry<Long, String> e : b.blocks.entrySet()) {
                    String now = blocks.get(e.getKey());
                    String prev = swap.putIfAbsent(e.getValue(), now);
                    if (prev != null && !prev.equals(now)) {
                        ok = false;
                        break;
                    }
                }
                if (!ok) continue;
                swap.entrySet()
                    .removeIf(
                        e -> e.getKey()
                            .equals(e.getValue()));
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", variantId);
                m.put("settings", st);
                m.put("base", b.id);
                m.put("swap", swap);
                if (!nbts.equals(b.nbts)) m.put("nbt", nbts);
                if (!textures.equals(b.textures)) m.put("gtTextures", textures);
                keep(v, m);
                return;
            }
            bases.add(new Base(variantId, blocks, nbts, textures));

            // Encode: palette + run-length over y, z, x.
            int w = maxX - minX + 1, h = maxY - minY + 1, l = maxZ - minZ + 1;
            List<String> palette = new ArrayList<>();
            palette.add("air");
            Map<String, Integer> pidx = new HashMap<>();
            List<Integer> rle = new ArrayList<>();
            int run = 0, last = -1;
            for (int y2 = 0; y2 < h; y2++) for (int z2 = 0; z2 < l; z2++) for (int x2 = 0; x2 < w; x2++) {
                String ref = blocks.get(HintRecorder.key(x2 + minX, y2 + minY, z2 + minZ));
                int id = 0;
                if (ref != null) {
                    Integer got = pidx.get(ref);
                    if (got == null) {
                        got = palette.size();
                        palette.add(ref);
                        pidx.put(ref, got);
                    }
                    id = got;
                }
                if (id == last) run++;
                else {
                    if (run > 0) {
                        rle.add(run);
                        rle.add(last);
                    }
                    last = id;
                    run = 1;
                }
            }
            if (run > 0) {
                rle.add(run);
                rle.add(last);
            }
            List<String> hintPalette = new ArrayList<>();
            Map<String, Integer> hidx = new HashMap<>();
            List<int[]> hintList = new ArrayList<>();
            for (Map.Entry<Long, String> e : hintMap.entrySet()) {
                Integer got = hidx.get(e.getValue());
                if (got == null) {
                    got = hintPalette.size();
                    hintPalette.add(e.getValue());
                    hidx.put(e.getValue(), got);
                }
                long k = e.getKey();
                hintList.add(new int[] { HintRecorder.keyX(k), HintRecorder.keyY(k), HintRecorder.keyZ(k), got });
            }

            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", variantId);
            m.put("settings", st);
            if (tooTall) m.put("fromHologram", true);
            m.put("origin", new int[] { minX, minY, minZ });
            m.put("size", new int[] { w, h, l });
            m.put("blockCount", blocks.size());
            m.put("palette", palette);
            m.put("blocks", rle);
            if (!nbts.isEmpty()) m.put("nbt", nbts);
            if (!textures.isEmpty()) m.put("gtTextures", textures);
            m.put("hintPalette", hintPalette);
            m.put("hints", hintList);
            keep(v, m);
        }

        private void keep(Variant v, Map<String, Object> m) {
            v.built = GSON.toJson(m);
            outputChars += v.built.length();
            if (outputChars > MAX_OUTPUT_CHARS && buildIndex < toBuild.size()) {
                truncated = true;
                errors.add(
                    "stopped after " + buildIndex
                        + " of "
                        + toBuild.size()
                        + " variants: output over "
                        + MAX_OUTPUT_CHARS
                        + " characters");
                toBuild.subList(buildIndex, toBuild.size())
                    .clear();
            }
        }

        private void clearDrops(int x0, int y0, int z0, int x1, int y1, int z1) {
            try {
                List<EntityItem> list = world.getEntitiesWithinAABB(
                    EntityItem.class,
                    AxisAlignedBB.getBoundingBox(x0, y0, z0, x1 + 1, y1 + 1, z1 + 1));
                for (EntityItem e : list) e.setDead();
            } catch (Throwable ignored) {}
        }
    }

    // -------------------------------------------------------------- output

    private void writeMachine(MachineJob j) throws Exception {
        Candidate c = j.c;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", c.key);
        m.put("source", c.source);
        if (c.mteId >= 0) m.put("mteId", c.mteId);
        m.put("metaName", c.metaName);
        m.put("display", c.display);
        m.put("class", c.className);
        if (c.tooltip != null) m.put("tooltip", c.tooltip);
        if (j.controller != null) m.put("controller", j.controller);
        m.put("channels", j.channels);
        Map<String, Object> shapes = new TreeMap<>();
        for (Map.Entry<String, Map<String, Integer>> e : j.channelShapes.entrySet()) shapes.put(
            e.getKey(),
            e.getValue()
                .size());
        m.put("channelShapeCounts", shapes);
        m.put("hintPasses", j.hintPasses);
        m.put("truncated", j.truncated);
        m.put("errors", j.errors);
        List<String> vs = new ArrayList<>();
        for (Variant v : j.toBuild) if (v.built != null) vs.add(v.built);
        // Variants are already JSON text: stream them in rather than build
        // one big string.
        String head = GSON.toJson(m);
        zip.putNextEntry(new ZipEntry("multiblocks/" + c.key.replaceAll("[^A-Za-z0-9._@-]", "_") + ".json"));
        zip.write(
            head.substring(0, head.length() - 1)
                .getBytes(StandardCharsets.UTF_8));
        zip.write(",\"variants\":[".getBytes(StandardCharsets.UTF_8));
        for (int i = 0; i < vs.size(); i++) {
            if (i > 0) zip.write(',');
            zip.write(
                vs.get(i)
                    .getBytes(StandardCharsets.UTF_8));
        }
        zip.write("]}".getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();

        variantsTotal += vs.size();
        if (vs.isEmpty()) failed++;
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("key", c.key);
        s.put("display", c.display);
        s.put("class", c.className);
        s.put("variants", vs.size());
        s.put("channels", j.channels);
        s.put("truncated", j.truncated);
        if (!j.errors.isEmpty()) s.put("errors", j.errors.size() > 3 ? j.errors.subList(0, 3) : j.errors);
        summary.add(s);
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

    private static Field isRemoteField;

    private void setRemote(boolean remote) {
        if (isRemoteField == null) {
            isRemoteField = ReflectionHelper.findField(World.class, "isRemote", "field_72995_K");
            isRemoteField.setAccessible(true);
        }
        try {
            isRemoteField.setBoolean(world, remote);
        } catch (IllegalAccessException e) {
            throw new IllegalStateException("could not switch World.isRemote", e);
        }
        if (world.isRemote != remote) throw new IllegalStateException("could not switch World.isRemote");
    }

    static MessageDigest sha1Digest() {
        try {
            return MessageDigest.getInstance("SHA-1");
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static String hex(byte[] d) {
        StringBuilder sb = new StringBuilder();
        for (byte b : d) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    static String sha1(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-1")
                .digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(s.hashCode());
        }
    }

    // ------------------------------------------------------- change capture

    /** Every block a build sets, through StructureLib's world mixin. */
    static class ChangeLog implements BlockChangeListener {

        static class Change {

            int x, y, z, meta;
            Block block;
        }

        static boolean active;
        static World world;
        static Thread thread;
        static final Set<Long> changed = new LinkedHashSet<>();
        /** First old block at each changed position. */
        static final Map<Long, Change> originals = new LinkedHashMap<>();
        private static boolean installed;

        static void install() {
            if (installed) return;
            installed = true;
            BlockChangeNotifier.addListener(new ChangeLog());
        }

        static void begin(World w) {
            reset();
            world = w;
            thread = Thread.currentThread();
            active = true;
        }

        static void reset() {
            changed.clear();
            originals.clear();
        }

        @Override
        public void onBlockChange(World w, Chunk chunk, int x, int y, int z, Block oldBlock, Block newBlock,
            int oldMeta, int newMeta) {
            // oldBlock is only known when the caller asked for neighbour
            // updates (flag 1); otherwise World.setBlock never read it and it
            // is null. The build area starts as air, so null means air.
            if (!active || w != world || Thread.currentThread() != thread) return;
            long k = HintRecorder.key(x, y, z);
            changed.add(k);
            if (!originals.containsKey(k)) {
                Change c = new Change();
                c.x = x;
                c.y = y;
                c.z = z;
                c.block = oldBlock;
                c.meta = oldMeta;
                originals.put(k, c);
            }
        }
    }
}
