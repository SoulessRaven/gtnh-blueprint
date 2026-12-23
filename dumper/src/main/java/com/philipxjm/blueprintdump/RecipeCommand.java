package com.philipxjm.blueprintdump;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import net.minecraft.client.Minecraft;
import net.minecraft.command.CommandBase;
import net.minecraft.command.ICommandSender;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.crafting.CraftingManager;
import net.minecraft.item.crafting.FurnaceRecipes;
import net.minecraft.item.crafting.IRecipe;
import net.minecraft.item.crafting.ShapedRecipes;
import net.minecraft.item.crafting.ShapelessRecipes;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.EnumChatFormatting;
import net.minecraftforge.fluids.FluidStack;
import net.minecraftforge.oredict.OreDictionary;
import net.minecraftforge.oredict.ShapedOreRecipe;
import net.minecraftforge.oredict.ShapelessOreRecipe;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

/**
 * {@code /blueprintrecipes} (client): writes the pack's recipes to
 * {@code .minecraft/blueprint-recipes.zip}, for working out the earliest tier
 * at which each item can be made. Reads registries only; changes nothing.
 * <ul>
 * <li>{@code items.json}: every item named in a recipe, "mod:name@meta" ("@*" for any meta).</li>
 * <li>{@code alts.json}: ingredient choices, each a list of item indexes (an ore dictionary slot
 * lists every item that fits).</li>
 * <li>{@code recipes.jsonl}: one recipe a line. {@code t}: craft, furnace, gt (with {@code map},
 * {@code eut}, {@code dur}, {@code sv} = special value, the coil heat for the blast furnace),
 * asl (assembly line, with {@code research}), inscriber (AE2). {@code in}: [alt index, count]
 * (count 0: not used up, like a programmed circuit). {@code fin}/{@code fout}: [fluid, litres].
 * {@code out}: [item index, count, chance out of 10000].</li>
 * <li>{@code t} thaum: Thaumcraft's own list as the pack changed it ({@code map} arcane, infusion or
 * crucible, with {@code research}). {@code t} nei: every other mod's recipes as NEI lists them, one
 * {@code map} per NEI tab (Avaritia, Botania, Blood Magic, Forestry, TConstruct, Railcraft, EnderIO,
 * Witchery, AE2's own crafting...); {@code oth}: the tab's other stacks (fuel, byproducts).</li>
 * <li>{@code nei.json}: each NEI tab dumped: id, name, handler class, recipe count, and its
 * catalysts (the machines and workstations NEI shows beside it) as item indexes.</li>
 * <li>{@code machines.json}: each GregTech machine id with its class chain, tier and the recipe
 * maps it runs, so a recipe map's tier is the tier of the cheapest machine that runs it. Steam
 * multiblocks have {@code tierRecipes}: the voltage tier of the recipes they run up to, read on the
 * unbuilt machine (the lowest casing's limit where the casings decide).</li>
 * </ul>
 */
public class RecipeCommand extends CommandBase {

    private static final Gson GSON = new GsonBuilder().disableHtmlEscaping()
        .create();

    private final Map<String, Integer> items = new LinkedHashMap<>();
    private final Map<String, Integer> alts = new LinkedHashMap<>();
    private int skipped;
    private final Map<String, Integer> skippedTypes = new HashMap<>();

    @Override
    public String getCommandName() {
        return "blueprintrecipes";
    }

    @Override
    public String getCommandUsage(ICommandSender sender) {
        return "/blueprintrecipes - write the pack's recipes to blueprint-recipes.zip";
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
        items.clear();
        alts.clear();
        skipped = 0;
        skippedTypes.clear();
        File out = new File(Minecraft.getMinecraft().mcDataDir, "blueprint-recipes.zip");
        int[] counts = new int[7];
        List<Map<String, Object>> neiTabs = new ArrayList<>();
        try (ZipOutputStream zip = new ZipOutputStream(new FileOutputStream(out))) {
            zip.putNextEntry(new ZipEntry("recipes.jsonl"));
            Writer w = new OutputStreamWriter(zip, StandardCharsets.UTF_8);
            counts[0] = crafting(w);
            counts[1] = furnace(w);
            counts[2] = gregtech(w);
            counts[3] = assemblyLine(w);
            counts[4] = inscriber(w);
            counts[5] = thaumcraft(w);
            counts[6] = nei(w, neiTabs);
            w.flush();
            zip.closeEntry();
            Textures.put(zip, "items.json", GSON.toJson(new ArrayList<>(items.keySet())));
            List<List<Integer>> altList = new ArrayList<>();
            for (String a : alts.keySet()) {
                List<Integer> l = new ArrayList<>();
                if (!a.isEmpty()) for (String s : a.split(",")) l.add(Integer.parseInt(s));
                altList.add(l);
            }
            Textures.put(zip, "alts.json", GSON.toJson(altList));
            Textures.put(zip, "machines.json", GSON.toJson(machines()));
            Textures.put(zip, "nei.json", GSON.toJson(neiTabs));
            Map<String, Object> info = new LinkedHashMap<>();
            info.put("crafting", counts[0]);
            info.put("furnace", counts[1]);
            info.put("gregtech", counts[2]);
            info.put("assemblyLine", counts[3]);
            info.put("inscriber", counts[4]);
            info.put("thaumcraft", counts[5]);
            info.put("nei", counts[6]);
            info.put("skippedCraftingRecipes", skipped);
            info.put("skippedTypes", skippedTypes);
            Textures.put(zip, "info.json", GSON.toJson(info));
            say(
                sender,
                EnumChatFormatting.GREEN + "Wrote "
                    + (counts[0] + counts[1] + counts[2] + counts[3] + counts[4] + counts[5] + counts[6])
                    + " recipes ("
                    + counts[0]
                    + " crafting, "
                    + counts[2]
                    + " GregTech, "
                    + counts[6]
                    + " from NEI, "
                    + items.size()
                    + " items) to "
                    + out.getAbsolutePath());
        } catch (Throwable t) {
            say(sender, EnumChatFormatting.RED + "Recipe dump failed: " + t);
            t.printStackTrace();
        }
    }

    // ------------------------------------------------------------ sources

    private int crafting(Writer w) throws Exception {
        int n = 0;
        for (Object o : CraftingManager.getInstance()
            .getRecipeList()) {
            if (!(o instanceof IRecipe)) continue;
            IRecipe r = (IRecipe) o;
            ItemStack result = r.getRecipeOutput();
            if (result == null || result.getItem() == null) continue;
            List<Object> inputs = craftingInputs(r);
            if (inputs == null) {
                skipped++;
                skippedTypes.merge(
                    r.getClass()
                        .getName(),
                    1,
                    Integer::sum);
                continue;
            }
            Map<String, Object> rec = new LinkedHashMap<>();
            rec.put("t", "craft");
            rec.put("in", ingredients(inputs));
            rec.put("out", java.util.Collections.singletonList(output(result, 10000)));
            line(w, rec);
            n++;
        }
        return n;
    }

    /** The ingredient slots of a crafting recipe, each an ItemStack, a list of ItemStacks, or null. */
    @SuppressWarnings("unchecked")
    private static List<Object> craftingInputs(IRecipe r) {
        if (r instanceof ShapedOreRecipe) return Arrays.asList(((ShapedOreRecipe) r).getInput());
        if (r instanceof ShapelessOreRecipe) return new ArrayList<>(((ShapelessOreRecipe) r).getInput());
        if (r instanceof ShapedRecipes) return Arrays.asList((Object[]) ((ShapedRecipes) r).recipeItems);
        if (r instanceof ShapelessRecipes) return new ArrayList<>(((ShapelessRecipes) r).recipeItems);
        // IC2 (AdvRecipe, AdvShapelessRecipe), AE2 (appeng.recipes.game), Blood Magic orb recipes and
        // similar: an "input" array or list of stacks, lists, IRecipeInput (getInputs()), AE2
        // IIngredient (getItemStackSet()) or, for Blood Magic, an Integer: the lowest blood orb tier.
        Object in = field(r, "input");
        Collection<?> slots = in instanceof Object[] ? Arrays.asList((Object[]) in)
            : in instanceof Collection ? (Collection<?>) in : null;
        if (slots == null) return null;
        List<Object> l = new ArrayList<>();
        for (Object x : slots) {
            if (x == null || x instanceof ItemStack || x instanceof List) {
                l.add(x);
                continue;
            }
            if (x instanceof Integer) {
                List<Object> orbs = new ArrayList<>();
                for (int t = Math.max(1, (Integer) x); t <= ORBS.length; t++) {
                    Object o = Item.itemRegistry.getObject("AWWayofTime:" + ORBS[t - 1]);
                    if (o instanceof Item) orbs.add(new ItemStack((Item) o));
                }
                if (orbs.isEmpty()) return null;
                l.add(new Counted(orbs, 0)); // the orb is not used up
                continue;
            }
            Object list = call(x, "getInputs");
            if (list instanceof List) {
                l.add(list);
                continue;
            }
            Object set = call(x, "getItemStackSet");
            if (set instanceof ItemStack[]) {
                l.add(new ArrayList<Object>(Arrays.asList((ItemStack[]) set)));
                continue;
            }
            if (Boolean.TRUE.equals(call(x, "isAir"))) continue;
            return null;
        }
        return l;
    }

    private static final String[] ORBS = { "weakBloodOrb", "apprenticeBloodOrb", "magicianBloodOrb", "masterBloodOrb",
        "archmageBloodOrb", "transcendentBloodOrb" };

    private int furnace(Writer w) throws Exception {
        int n = 0;
        for (Object e : FurnaceRecipes.smelting()
            .getSmeltingList()
            .entrySet()) {
            Map.Entry<?, ?> en = (Map.Entry<?, ?>) e;
            if (!(en.getKey() instanceof ItemStack) || !(en.getValue() instanceof ItemStack)) continue;
            Map<String, Object> rec = new LinkedHashMap<>();
            rec.put("t", "furnace");
            rec.put("in", ingredients(Arrays.asList(en.getKey())));
            rec.put("out", java.util.Collections.singletonList(output((ItemStack) en.getValue(), 10000)));
            line(w, rec);
            n++;
        }
        return n;
    }

    private int gregtech(Writer w) throws Exception {
        Class<?> rm;
        try {
            rm = Class.forName("gregtech.api.recipe.RecipeMap");
        } catch (ClassNotFoundException e) {
            return 0;
        }
        Map<?, ?> maps = (Map<?, ?>) rm.getField("ALL_RECIPE_MAPS")
            .get(null);
        Method all = rm.getMethod("getAllRecipes");
        int n = 0;
        for (Map.Entry<?, ?> e : maps.entrySet()) {
            String name = String.valueOf(e.getKey());
            Collection<?> recipes;
            try {
                recipes = (Collection<?>) all.invoke(e.getValue());
            } catch (Throwable t) {
                continue;
            }
            for (Object r : recipes) {
                if (Boolean.FALSE.equals(field(r, "mEnabled"))) continue;
                Map<String, Object> rec = new LinkedHashMap<>();
                rec.put("t", "gt");
                rec.put("map", name);
                rec.put("eut", field(r, "mEUt"));
                rec.put("dur", field(r, "mDuration"));
                Object sv = field(r, "mSpecialValue");
                if (sv instanceof Integer && (Integer) sv != 0) rec.put("sv", sv);
                if (Boolean.TRUE.equals(field(r, "mFakeRecipe"))) rec.put("fake", true);
                if (Boolean.TRUE.equals(field(r, "mHidden"))) rec.put("hidden", true);
                ItemStack[] ins = (ItemStack[]) field(r, "mInputs");
                Object[][] oreAlt = r.getClass()
                    .getSimpleName()
                    .endsWith("WithAlt") ? (Object[][]) field(r, "mOreDictAlt") : null;
                List<Object> slots = new ArrayList<>();
                if (ins != null) for (int i = 0; i < ins.length; i++) {
                    if (oreAlt != null && i < oreAlt.length && oreAlt[i] != null && oreAlt[i].length > 0) {
                        List<Object> l = new ArrayList<>(Arrays.asList(oreAlt[i]));
                        slots.add(new Counted(l, ins[i] == null ? 1 : ins[i].stackSize));
                    } else slots.add(ins[i]);
                }
                rec.put("in", ingredients(slots));
                putFluids(rec, "fin", (FluidStack[]) field(r, "mFluidInputs"));
                ItemStack[] outs = (ItemStack[]) field(r, "mOutputs");
                int[] chances = (int[]) field(r, "mOutputChances");
                List<Object[]> o = new ArrayList<>();
                if (outs != null) for (int i = 0; i < outs.length; i++) {
                    if (outs[i] == null || outs[i].getItem() == null) continue;
                    o.add(output(outs[i], chances != null && i < chances.length ? chances[i] : 10000));
                }
                rec.put("out", o);
                putFluids(rec, "fout", (FluidStack[]) field(r, "mFluidOutputs"));
                line(w, rec);
                n++;
            }
        }
        return n;
    }

    private int assemblyLine(Writer w) throws Exception {
        Class<?> c;
        try {
            c = Class.forName("gregtech.api.util.GTRecipe$RecipeAssemblyLine");
        } catch (ClassNotFoundException e) {
            return 0;
        }
        int n = 0;
        for (Object r : (List<?>) c.getField("sAssemblylineRecipes")
            .get(null)) {
            Map<String, Object> rec = new LinkedHashMap<>();
            rec.put("t", "asl");
            rec.put("eut", field(r, "mEUt"));
            rec.put("dur", field(r, "mDuration"));
            ItemStack research = (ItemStack) field(r, "mResearchItem");
            if (research != null && research.getItem() != null) rec.put("research", item(research));
            rec.put("researchEut", field(r, "mResearchVoltage"));
            ItemStack[] ins = (ItemStack[]) field(r, "mInputs");
            Object[][] alt = (Object[][]) field(r, "mOreDictAlt");
            List<Object> slots = new ArrayList<>();
            if (ins != null) for (int i = 0; i < ins.length; i++) {
                if (alt != null && i < alt.length && alt[i] != null && alt[i].length > 0) slots
                    .add(new Counted(new ArrayList<>(Arrays.asList(alt[i])), ins[i] == null ? 1 : ins[i].stackSize));
                else slots.add(ins[i]);
            }
            rec.put("in", ingredients(slots));
            putFluids(rec, "fin", (FluidStack[]) field(r, "mFluidInputs"));
            ItemStack o = (ItemStack) field(r, "mOutput");
            if (o == null || o.getItem() == null) continue;
            rec.put("out", java.util.Collections.singletonList(output(o, 10000)));
            line(w, rec);
            n++;
        }
        return n;
    }

    /** AE2's Inscriber (processors, presses), through its public API. */
    private int inscriber(Writer w) throws Exception {
        Collection<?> recipes;
        try {
            Object api = Class.forName("appeng.api.AEApi")
                .getMethod("instance")
                .invoke(null);
            Object reg = call(api, "registries");
            recipes = (Collection<?>) call(call(reg, "inscriber"), "getRecipes");
        } catch (Throwable t) {
            return 0;
        }
        if (recipes == null) return 0;
        int n = 0;
        for (Object r : recipes) {
            List<Object> slots = new ArrayList<>();
            Object in = call(r, "getInputs");
            if (in instanceof List) slots.add(new Counted(new ArrayList<Object>((List<?>) in), 1));
            for (String side : new String[] { "getTopOptional", "getBottomOptional" }) {
                Object opt = call(r, side);
                Object present = opt == null ? null : call(opt, "isPresent");
                if (Boolean.TRUE.equals(present)) {
                    // Presses are kept (count 0) unless the recipe consumes them.
                    Object type = call(r, "getProcessType");
                    boolean press = type != null && "INSCRIBE".equals(String.valueOf(type));
                    Object stack = call(opt, "get");
                    slots.add(new Counted(new ArrayList<Object>(Arrays.asList(stack)), press ? 0 : 1));
                }
            }
            Object out = call(r, "getOutput");
            if (!(out instanceof ItemStack)) continue;
            Map<String, Object> rec = new LinkedHashMap<>();
            rec.put("t", "inscriber");
            rec.put("in", ingredients(slots));
            rec.put("out", java.util.Collections.singletonList(output((ItemStack) out, 10000)));
            line(w, rec);
            n++;
        }
        return n;
    }

    /**
     * Thaumcraft's recipe list (arcane worktable, infusion, crucible), as GTNH's scripts left it. Read
     * here rather than from NEI, whose Thaumcraft tabs show only what the player has researched.
     */
    private int thaumcraft(Writer w) throws Exception {
        List<?> list;
        try {
            list = (List<?>) Class.forName("thaumcraft.api.ThaumcraftApi")
                .getMethod("getCraftingRecipes")
                .invoke(null);
        } catch (Throwable t) {
            return 0;
        }
        int n = 0;
        for (Object r : list) {
            String kind = r.getClass()
                .getSimpleName();
            List<Object> slots = new ArrayList<>();
            Object out;
            String map;
            if (kind.contains("Arcane")) {
                map = "arcane";
                Object in = call(r, "getInput");
                if (in instanceof Object[]) slots.addAll(Arrays.asList((Object[]) in));
                else if (in instanceof Collection) slots.addAll((Collection<?>) in);
                out = call(r, "getRecipeOutput");
            } else if (kind.startsWith("InfusionRecipe")) {
                map = "infusion";
                Object centre = call(r, "getRecipeInput");
                slots.add(centre);
                Object comps = call(r, "getComponents");
                if (comps instanceof Object[]) slots.addAll(Arrays.asList((Object[]) comps));
                out = call(r, "getRecipeOutput");
            } else if (kind.startsWith("CrucibleRecipe")) {
                map = "crucible";
                Object cat = field(r, "catalyst");
                if (cat instanceof String) slots.add(new ArrayList<Object>(OreDictionary.getOres((String) cat)));
                else slots.add(cat);
                out = call(r, "getRecipeOutput");
            } else continue;
            if (!(out instanceof ItemStack) || ((ItemStack) out).getItem() == null) continue;
            List<Object> fixed = new ArrayList<>();
            for (Object x : slots) fixed.add(x instanceof ItemStack ? withCount((ItemStack) x, 1) : x);
            Map<String, Object> rec = new LinkedHashMap<>();
            rec.put("t", "thaum");
            rec.put("map", map);
            Object research = field(r, "research");
            if (research != null) rec.put("research", String.valueOf(research));
            rec.put("in", ingredients(fixed));
            rec.put("out", java.util.Collections.singletonList(output((ItemStack) out, 10000)));
            line(w, rec);
            n++;
        }
        return n;
    }

    private static ItemStack withCount(ItemStack s, int n) {
        ItemStack c = s.copy();
        c.stackSize = n;
        return c;
    }

    /**
     * Every NEI recipe tab not covered above: for each tab, what its "show all recipes" links load
     * (the transfer rectangles that clicking the arrow in a machine's screen uses, and the tab's
     * overlay id). GregTech's own tabs, vanilla crafting and smelting, and Thaumcraft's are skipped:
     * they are read directly.
     */
    private int nei(Writer w, List<Map<String, Object>> tabs) throws Exception {
        List<Object> handlers = new ArrayList<>();
        Class<?> gcr, cat;
        try {
            gcr = Class.forName("codechicken.nei.recipe.GuiCraftingRecipe");
            cat = Class.forName("codechicken.nei.recipe.RecipeCatalysts");
        } catch (ClassNotFoundException e) {
            return 0;
        }
        for (String f : new String[] { "craftinghandlers", "serialCraftingHandlers" }) {
            Object l = gcr.getField(f)
                .get(null);
            if (l instanceof Collection) for (Object h : (Collection<?>) l) if (!handlers.contains(h)) handlers.add(h);
        }
        Class<?> irh = Class.forName("codechicken.nei.recipe.IRecipeHandler");
        Method getId = cat.getMethod("getRecipeID", irh);
        Method getCats = cat.getMethod("getRecipeCatalysts", irh);
        int n = 0;
        long neiStart = System.currentTimeMillis();
        for (Object h : handlers) {
            String cls = h.getClass()
                .getName();
            if (skipNei(h)) continue;
            long t0 = System.currentTimeMillis();
            Map<String, Object> tab = new LinkedHashMap<>();
            String id;
            try {
                id = String.valueOf(getId.invoke(null, h));
            } catch (Throwable t) {
                id = cls;
            }
            tab.put("id", id);
            tab.put("name", String.valueOf(call(h, "getRecipeName")));
            tab.put("cls", cls);
            List<Integer> cats = new ArrayList<>();
            try {
                for (Object ps : (List<?>) getCats.invoke(null, h)) for (ItemStack s : stacks(ps)) {
                    int i = item(s);
                    if (!cats.contains(i)) cats.add(i);
                }
            } catch (Throwable ignored) {}
            tab.put("catalysts", cats);
            // The ids that list everything this tab shows.
            List<Object[]> queries = new ArrayList<>();
            Object rects = field(h, "transferRects");
            if (rects instanceof Collection) for (Object rect : (Collection<?>) rects) {
                Object oid = field(rect, "outputId");
                Object res = field(rect, "results");
                if (oid instanceof String)
                    queries.add(new Object[] { oid, res instanceof Object[] ? res : new Object[0] });
            }
            Object ov = call(h, "getOverlayIdentifier");
            if (ov instanceof String) queries.add(new Object[] { ov, new Object[0] });
            java.util.Set<String> seen = new java.util.HashSet<>();
            int count = 0;
            String err = null;
            for (Object[] q : queries) {
                if (!seen.add("q:" + q[0] + Arrays.deepToString((Object[]) q[1]))) continue;
                Object loaded;
                try {
                    Method m = h.getClass()
                        .getMethod("getRecipeHandler", String.class, Object[].class);
                    loaded = m.invoke(h, q[0], q[1]);
                } catch (Throwable t) {
                    err = String.valueOf(t.getCause() != null ? t.getCause() : t);
                    continue;
                }
                Object num = call(loaded, "numRecipes");
                int total = num instanceof Integer ? (Integer) num : 0;
                for (int i = 0; i < total; i++) {
                    try {
                        Map<String, Object> rec = neiRecipe(loaded, i, id);
                        if (rec == null) continue;
                        String sig = GSON.toJson(rec);
                        if (!seen.add(sig)) continue;
                        line(w, rec);
                        count++;
                    } catch (Throwable t) {
                        err = String.valueOf(t);
                    }
                }
            }
            // A tab with no "show all" link: ask it how each item seen so far is made, within a time limit.
            if (count == 0 && System.currentTimeMillis() - neiStart < 300_000) {
                long stop = System.currentTimeMillis() + 15_000;
                Method m = null;
                try {
                    m = h.getClass()
                        .getMethod("getRecipeHandler", String.class, Object[].class);
                } catch (Throwable ignored) {}
                List<String> keys = new ArrayList<>(items.keySet());
                for (int k = 0; m != null && k < keys.size() && System.currentTimeMillis() < stop; k++) {
                    ItemStack st = stackOf(keys.get(k));
                    if (st == null) continue;
                    try {
                        Object loaded = m.invoke(h, "item", new Object[] { st });
                        Object num = call(loaded, "numRecipes");
                        int total = num instanceof Integer ? (Integer) num : 0;
                        for (int i = 0; i < total; i++) {
                            Map<String, Object> rec = neiRecipe(loaded, i, id);
                            if (rec == null || !seen.add(GSON.toJson(rec))) continue;
                            line(w, rec);
                            count++;
                        }
                    } catch (Throwable t) {
                        err = String.valueOf(t.getCause() != null ? t.getCause() : t);
                    }
                }
                tab.put("byItem", true);
            }
            tab.put("n", count);
            tab.put("ms", System.currentTimeMillis() - t0);
            if (err != null) tab.put("err", err);
            tabs.add(tab);
            n += count;
        }
        return n;
    }

    /** GregTech's tabs, vanilla crafting, smelting, fuel and brewing, Thaumcraft's: read directly. */
    private static boolean skipNei(Object h) {
        for (Class<?> k = h.getClass(); k != null; k = k.getSuperclass()) {
            String c = k.getName();
            if (c.startsWith("gregtech.nei.") || c.equals("codechicken.nei.recipe.ShapedRecipeHandler")
                || c.equals("codechicken.nei.recipe.ShapelessRecipeHandler")
                || c.equals("codechicken.nei.recipe.FurnaceRecipeHandler")
                || c.equals("codechicken.nei.recipe.FuelRecipeHandler")
                || c.equals("codechicken.nei.recipe.BrewingRecipeHandler")
                || c.contains("thaumcraftneiplugin")) return true;
        }
        return false;
    }

    private Map<String, Object> neiRecipe(Object handler, int i, String id) throws Exception {
        Class<?> irh = Class.forName("codechicken.nei.recipe.IRecipeHandler");
        List<?> ins = (List<?>) irh.getMethod("getIngredientStacks", int.class)
            .invoke(handler, i);
        List<?> outs = (List<?>) irh.getMethod("getResultStacks", int.class)
            .invoke(handler, i);
        List<?> others = (List<?>) irh.getMethod("getOtherStacks", int.class)
            .invoke(handler, i);
        List<Object[]> o = new ArrayList<>();
        if (outs != null) for (Object ps : outs) {
            List<ItemStack> st = stacks(ps);
            if (st.isEmpty()) continue;
            Object ch = call(ps, "getChance");
            int chance = ch instanceof Integer && (Integer) ch > 0 ? (Integer) ch : 10000;
            o.add(output(st.get(0), chance));
        }
        if (o.isEmpty()) return null;
        List<Object> slots = new ArrayList<>();
        if (ins != null) for (Object ps : ins) {
            List<ItemStack> st = stacks(ps);
            if (!st.isEmpty()) slots.add(new Counted(new ArrayList<Object>(st), Math.max(1, st.get(0).stackSize)));
        }
        Map<String, Object> rec = new LinkedHashMap<>();
        rec.put("t", "nei");
        rec.put("map", id);
        rec.put("in", ingredients(slots));
        rec.put("out", o);
        if (others != null && !others.isEmpty()) {
            List<Integer> oth = new ArrayList<>();
            for (Object ps : others) for (ItemStack s : stacks(ps)) {
                int k = item(s);
                if (!oth.contains(k)) oth.add(k);
                break;
            }
            if (!oth.isEmpty()) rec.put("oth", oth);
        }
        return rec;
    }

    /** "mod:name@meta" back to a stack ("@*" as meta 0). */
    private static ItemStack stackOf(String key) {
        int at = key.lastIndexOf('@');
        Object it = Item.itemRegistry.getObject(key.substring(0, at));
        if (!(it instanceof Item)) return null;
        String meta = key.substring(at + 1);
        return new ItemStack((Item) it, 1, "*".equals(meta) ? 0 : Integer.parseInt(meta));
    }

    /** A PositionedStack's choices (every permutation), or its one stack. */
    private static List<ItemStack> stacks(Object ps) {
        List<ItemStack> l = new ArrayList<>();
        Object items = field(ps, "items");
        if (items instanceof ItemStack[]) {
            for (ItemStack s : (ItemStack[]) items) if (s != null && s.getItem() != null) l.add(s);
        }
        if (l.isEmpty()) {
            Object one = field(ps, "item");
            if (one instanceof ItemStack && ((ItemStack) one).getItem() != null) l.add((ItemStack) one);
        }
        return l;
    }

    /** Each GregTech machine: class chain, tier, the recipe maps it runs. */
    private List<Map<String, Object>> machines() {
        List<Map<String, Object>> out = new ArrayList<>();
        Object[] mtes;
        try {
            mtes = (Object[]) Class.forName("gregtech.api.GregTechAPI")
                .getField("METATILEENTITIES")
                .get(null);
        } catch (Throwable t) {
            return out;
        }
        for (int id = 0; id < mtes.length; id++) {
            Object mte = mtes[id];
            if (mte == null) continue;
            List<String> maps = new ArrayList<>();
            Object avail = call(mte, "getAvailableRecipeMaps");
            if (avail instanceof Collection) for (Object m : (Collection<?>) avail) addMap(maps, m);
            addMap(maps, call(mte, "getRecipeMap"));
            if (maps.isEmpty()) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("item", "gregtech:gt.blockmachines@" + id);
            List<String> chain = new ArrayList<>();
            for (Class<?> k = mte.getClass(); k != null && k != Object.class; k = k.getSuperclass())
                chain.add(k.getSimpleName());
            m.put("chain", chain);
            Object tier = field(mte, "mTier");
            if (tier instanceof Number) m.put("tier", ((Number) tier).intValue());
            if (chain.contains("MTESteamMultiBlockBase")) {
                Object tierRecipes = call(mte, "getTierRecipes");
                if (tierRecipes instanceof Number) m.put("tierRecipes", ((Number) tierRecipes).intValue());
            }
            m.put("maps", maps);
            out.add(m);
        }
        return out;
    }

    private static void addMap(List<String> maps, Object m) {
        if (m == null) return;
        Object name = field(m, "unlocalizedName");
        if (name != null && !maps.contains(String.valueOf(name))) maps.add(String.valueOf(name));
    }

    // ------------------------------------------------------------ encoding

    /** An ingredient slot with its own choices and count (GregTech ore dictionary alternatives). */
    private static final class Counted {

        final List<Object> choices;
        final int count;

        Counted(List<Object> choices, int count) {
            this.choices = choices;
            this.count = count;
        }
    }

    /** Slots to [alt index, count]; identical slots merged with their counts added. */
    private List<int[]> ingredients(List<Object> slots) {
        Map<Integer, int[]> merged = new LinkedHashMap<>();
        for (Object s : slots) {
            if (s == null) continue;
            List<Object> choices;
            int count;
            if (s instanceof Counted) {
                choices = ((Counted) s).choices;
                count = ((Counted) s).count;
            } else if (s instanceof ItemStack) {
                choices = Arrays.asList(s);
                count = ((ItemStack) s).stackSize;
            } else if (s instanceof List) {
                choices = new ArrayList<>((List<?>) s);
                count = 1;
            } else continue;
            List<Integer> ids = new ArrayList<>();
            for (Object c : choices) {
                if (c instanceof ItemStack && ((ItemStack) c).getItem() != null) {
                    int i = item((ItemStack) c);
                    if (!ids.contains(i)) ids.add(i);
                }
            }
            if (ids.isEmpty()) continue;
            StringBuilder key = new StringBuilder();
            for (int i : ids) key.append(key.length() == 0 ? "" : ",")
                .append(i);
            Integer a = alts.get(key.toString());
            if (a == null) {
                a = alts.size();
                alts.put(key.toString(), a);
            }
            int[] prev = merged.get(a);
            if (prev == null) merged.put(a, new int[] { a, count });
            else prev[1] += count;
        }
        return new ArrayList<>(merged.values());
    }

    private Object[] output(ItemStack s, int chance) {
        return chance >= 10000 ? new Object[] { item(s), s.stackSize } : new Object[] { item(s), s.stackSize, chance };
    }

    private int item(ItemStack s) {
        Object name = Item.itemRegistry.getNameForObject(s.getItem());
        int meta = s.getItemDamage();
        String key = name + "@" + (meta == 32767 ? "*" : String.valueOf(meta));
        Integer i = items.get(key);
        if (i == null) {
            i = items.size();
            items.put(key, i);
        }
        return i;
    }

    private static void putFluids(Map<String, Object> rec, String key, FluidStack[] fluids) {
        if (fluids == null) return;
        List<Object[]> l = new ArrayList<>();
        for (FluidStack f : fluids) if (f != null && f.getFluid() != null) l.add(
            new Object[] { f.getFluid()
                .getName(), f.amount });
        if (!l.isEmpty()) rec.put(key, l);
    }

    private static void line(Writer w, Map<String, Object> rec) throws Exception {
        w.write(GSON.toJson(rec));
        w.write('\n');
    }

    // ------------------------------------------------------------ reflection

    private static Object field(Object o, String name) {
        if (o == null) return null;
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

    private static Object call(Object o, String name) {
        if (o == null) return null;
        try {
            Method m = o.getClass()
                .getMethod(name);
            m.setAccessible(true);
            return m.invoke(o);
        } catch (Throwable t) {
            return null;
        }
    }

    private static void say(ICommandSender sender, String msg) {
        sender.addChatMessage(new ChatComponentText(msg));
    }
}
