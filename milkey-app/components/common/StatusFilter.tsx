import React from 'react';
import { View, Text } from 'react-native';
import { Pressable } from '@/components/ui/HapticPressable';

export type ListStatus = 'all' | 'active' | 'inactive';
export type StatusCounts = { active: number; inactive: number };

export function StatusFilter({ value, counts, onChange, primary, text, muted }: {
    value: ListStatus; counts: StatusCounts | null; onChange: (value: ListStatus) => void;
    primary: string; text: string; muted: string;
}) {
    const choices: { id: ListStatus; label: string; count: number | null }[] = [
        { id: 'all', label: 'All', count: counts ? counts.active + counts.inactive : null },
        { id: 'active', label: 'Active', count: counts?.active ?? null },
        { id: 'inactive', label: 'Inactive', count: counts?.inactive ?? null },
    ];
    return (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6, marginBottom: 8 }}>
            {choices.map(choice => {
                const selected = value === choice.id;
                return (
                    <Pressable key={choice.id} accessibilityRole="button" accessibilityState={{ selected }}
                        accessibilityLabel={`${choice.label} ${choice.count === null ? 'count unavailable' : choice.count}`}
                        onPress={() => onChange(choice.id)}
                        style={{ paddingHorizontal: 11, paddingVertical: 6, borderRadius: 16, borderWidth: 1,
                            borderColor: selected ? primary : muted, backgroundColor: selected ? primary : 'transparent' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: selected ? '#fff' : text }}>
                            {choice.label} ({choice.count === null ? '—' : choice.count})
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
}
