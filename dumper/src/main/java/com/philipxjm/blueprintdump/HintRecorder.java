package com.philipxjm.blueprintdump;

import java.lang.reflect.Field;
import java.util.LinkedHashMap;
import java.util.Map;

import net.minecraft.block.Block;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.item.ItemStack;
import net.minecraft.util.IChatComponent;
import net.minecraft.util.IIcon;
import net.minecraft.world.World;

import com.gtnewhorizon.structurelib.CommonProxy;
import com.gtnewhorizon.structurelib.StructureLib;

import cpw.mods.fml.common.event.FMLInitializationEvent;
import cpw.mods.fml.common.event.FMLLoadCompleteEvent;
import cpw.mods.fml.common.event.FMLPreInitializationEvent;
import cpw.mods.fml.common.registry.GameData;

/**
 * Stands in for StructureLib's proxy while the multiblock dump runs. A
 * structure in hint mode ({@code construct(trigger, true)}) reports every
 * position it covers through {@code StructureLibAPI.hintParticle}, which
 * calls the proxy: this class records those calls instead of drawing
 * particles. Everything else, and every call from another thread, goes to
 * the real proxy.
 */
class HintRecorder extends CommonProxy {

    private static Field proxyField;
    private static HintRecorder installed;

    private final CommonProxy real;
    private Thread thread;
    private World world;
    /** Absolute position key -> hint, in visit order. */
    private Map<Long, String> hints;

    private HintRecorder(CommonProxy real) {
        this.real = real;
    }

    static synchronized HintRecorder install() throws Exception {
        if (installed != null) return installed;
        if (proxyField == null) {
            proxyField = StructureLib.class.getDeclaredField("proxy");
            proxyField.setAccessible(true);
        }
        CommonProxy real = (CommonProxy) proxyField.get(null);
        installed = new HintRecorder(real);
        proxyField.set(null, installed);
        return installed;
    }

    static synchronized void uninstall() {
        if (installed == null) return;
        try {
            proxyField.set(null, installed.real);
        } catch (Throwable t) {
            t.printStackTrace();
        }
        installed = null;
    }

    void begin(World w, Map<Long, String> out) {
        thread = Thread.currentThread();
        world = w;
        hints = out;
    }

    void end() {
        thread = null;
        world = null;
        hints = null;
    }

    private boolean recording(World w) {
        return hints != null && Thread.currentThread() == thread && w == world;
    }

    static long key(int x, int y, int z) {
        return ((long) (x + 33554432) << 38) | ((long) ((y + 2048) & 0xFFF) << 26) | (long) (z + 33554432);
    }

    static int keyX(long k) {
        return (int) (k >>> 38) - 33554432;
    }

    static int keyY(long k) {
        return (int) ((k >>> 26) & 0xFFF) - 2048;
    }

    static int keyZ(long k) {
        return (int) (k & 0x3FFFFFF) - 33554432;
    }

    private void put(int x, int y, int z, String hint) {
        long k = key(x, y, z);
        String old = hints.get(k);
        if (old == null) hints.put(k, hint);
        else if (!old.equals(hint) && !old.contains("|" + hint)) hints.put(k, old + "|" + hint);
    }

    static String blockRef(Block b, int meta) {
        String name = GameData.getBlockRegistry()
            .getNameForObject(b);
        return (name == null ? "?" + b.getClass()
            .getName() : name) + "@" + meta;
    }

    private static String iconRef(IIcon[] icons) {
        StringBuilder sb = new StringBuilder("icons:");
        for (int i = 0; i < icons.length; i++) {
            if (i > 0) sb.append(',');
            sb.append(icons[i] == null ? "" : icons[i].getIconName());
        }
        return sb.toString();
    }

    private static String tint(short[] rgba) {
        if (rgba == null || rgba.length < 3) return "";
        return String.format("#%02x%02x%02x", rgba[0] & 0xFF, rgba[1] & 0xFF, rgba[2] & 0xFF);
    }

    // --- recorded calls ---

    @Override
    public void hintParticleTinted(World w, int x, int y, int z, IIcon[] icons, short[] rgba) {
        if (recording(w)) put(x, y, z, iconRef(icons) + tint(rgba));
        else real.hintParticleTinted(w, x, y, z, icons, rgba);
    }

    @Override
    public void hintParticleTinted(World w, int x, int y, int z, Block block, int meta, short[] rgba) {
        if (recording(w)) put(x, y, z, blockRef(block, meta) + tint(rgba));
        else real.hintParticleTinted(w, x, y, z, block, meta, rgba);
    }

    @Override
    public void hintParticle(World w, int x, int y, int z, IIcon[] icons) {
        if (recording(w)) put(x, y, z, iconRef(icons));
        else real.hintParticle(w, x, y, z, icons);
    }

    @Override
    public void hintParticle(World w, int x, int y, int z, Block block, int meta) {
        if (recording(w)) put(x, y, z, blockRef(block, meta));
        else real.hintParticle(w, x, y, z, block, meta);
    }

    @Override
    public boolean updateHintParticleTint(EntityPlayer p, World w, int x, int y, int z, short[] rgba) {
        if (recording(w)) return true;
        return real.updateHintParticleTint(p, w, x, y, z, rgba);
    }

    @Override
    public boolean markHintParticleError(EntityPlayer p, World w, int x, int y, int z) {
        if (recording(w)) return true;
        return real.markHintParticleError(p, w, x, y, z);
    }

    @Override
    public void startHinting(World w) {
        if (!recording(w)) real.startHinting(w);
    }

    @Override
    public void endHinting(World w) {
        if (!recording(w)) real.endHinting(w);
    }

    // --- everything else goes to the real proxy ---

    @Override
    public EntityPlayer getCurrentPlayer() {
        return real.getCurrentPlayer();
    }

    @Override
    public boolean isCurrentPlayer(EntityPlayer p) {
        return real.isCurrentPlayer(p);
    }

    @Override
    public void addClientSideChatMessages(String... lines) {
        if (hints != null && Thread.currentThread() == thread) return;
        real.addClientSideChatMessages(lines);
    }

    @Override
    public void preInit(FMLPreInitializationEvent e) {
        real.preInit(e);
    }

    @Override
    public void init(FMLInitializationEvent e) {
        real.init(e);
    }

    @Override
    public long getOverworldTime() {
        return real.getOverworldTime();
    }

    @Override
    public void uploadChannels(ItemStack trigger) {
        real.uploadChannels(trigger);
    }

    @Override
    public void loadComplete(FMLLoadCompleteEvent e) {
        real.loadComplete(e);
    }

    @Override
    public void addThrottledChat(Object key, EntityPlayer p, IChatComponent text, short intervalRequired,
        boolean forceUpdateLastSend) {
        if (Thread.currentThread() == thread) return;
        real.addThrottledChat(key, p, text, intervalRequired, forceUpdateLastSend);
    }

    @Override
    public void displayConfigGUI(String category) {
        real.displayConfigGUI(category);
    }

    /** Kept for callers that want an ordered copy. */
    static Map<Long, String> newMap() {
        return new LinkedHashMap<>();
    }
}
