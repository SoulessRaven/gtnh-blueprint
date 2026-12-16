package com.philipxjm.blueprintdump;

import java.util.Set;

import net.minecraft.nbt.NBTBase;
import net.minecraft.nbt.NBTTagCompound;

/**
 * The {@code channels} compound of a hologram trigger stack, which notes
 * every channel name a structure asks for. StructureLib reads channel
 * settings ("length", "height", "coil", "glass"...) from this compound with
 * {@code hasKey}/{@code getInteger}, so after one hint pass the set holds the
 * channels that machine understands.
 */
class ChannelRecorder extends NBTTagCompound {

    private final Set<String> seen;

    ChannelRecorder(Set<String> seen) {
        this.seen = seen;
    }

    @Override
    public boolean hasKey(String key) {
        seen.add(key);
        return super.hasKey(key);
    }

    @Override
    public boolean hasKey(String key, int type) {
        seen.add(key);
        return super.hasKey(key, type);
    }

    @Override
    public int getInteger(String key) {
        seen.add(key);
        return super.getInteger(key);
    }

    @Override
    public NBTBase copy() {
        ChannelRecorder c = new ChannelRecorder(seen);
        for (Object k : func_150296_c()) {
            String key = (String) k;
            c.setTag(key, getTag(key).copy());
        }
        return c;
    }
}
