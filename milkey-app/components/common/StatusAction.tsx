import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { Power } from 'lucide-react-native';
import { Pressable } from '@/components/ui/HapticPressable';

// A status control, not a delete action. Its caller opens a confirmation first.
export function StatusAction({ isActive, label, onPress, primary, muted, style }: {
    isActive: boolean;
    label: string;
    onPress: () => void;
    primary: string;
    muted: string;
    style?: StyleProp<ViewStyle>;
}) {
    const color = isActive ? primary : muted;
    return (
        <Pressable
            accessibilityRole="switch"
            accessibilityLabel={`${label} active status`}
            accessibilityState={{ checked: isActive }}
            accessibilityHint={`Opens confirmation to ${isActive ? 'deactivate' : 'activate'} ${label}`}
            hitSlop={6}
            onPress={onPress}
            style={[style, { backgroundColor: color + '15', borderWidth: 1, borderColor: color + '40' }]}
        >
            <Power size={14} color={color} />
        </Pressable>
    );
}
