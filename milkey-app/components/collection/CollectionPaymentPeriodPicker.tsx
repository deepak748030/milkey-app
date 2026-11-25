import React, { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Calendar as CalendarIcon } from 'lucide-react-native';
import { Pressable } from '@/components/ui/HapticPressable';
import { SheetBackdrop } from '@/components/ui/SheetBackdrop';
import { PaymentRangeCalendar, type BlockedPeriod } from '@/components/PaymentRangeCalendar';
import { useTheme } from '@/hooks/useTheme';
import { validCollectionPaymentPeriod, type CollectionPaymentPeriod } from '@/lib/collectionPaymentPeriod';

type Props = {
    period: CollectionPaymentPeriod;
    onChange: (period: CollectionPaymentPeriod) => void;
    blockedPeriods: BlockedPeriod[];
};

const displayDate = (value: string) => value.split('-').reverse().join('/');

export function CollectionPaymentPeriodPicker({ period, onChange, blockedPeriods }: Props) {
    const { colors, isDark } = useTheme();
    const [visible, setVisible] = useState(false);
    const [selecting, setSelecting] = useState<'start' | 'end'>('start');
    const [draftStart, setDraftStart] = useState(period.start);
    const [error, setError] = useState('');

    const open = (type: 'start' | 'end') => {
        setDraftStart(period.start);
        setError('');
        setSelecting(type);
        setVisible(true);
    };

    return <>
        <View style={[styles.outer, { borderColor: isDark ? colors.foreground : '#000' }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Select start date" style={styles.date} onPress={() => open('start')}>
                <Text style={[styles.dateText, { color: colors.foreground }]}>{displayDate(period.start)}</Text><CalendarIcon size={14} color={colors.mutedForeground} />
            </Pressable>
            <Text style={[styles.arrow, { color: colors.mutedForeground }]}>→</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Select end date" style={styles.date} onPress={() => open('end')}>
                <Text style={[styles.dateText, { color: colors.foreground }]}>{displayDate(period.end)}</Text><CalendarIcon size={14} color={colors.mutedForeground} />
            </Pressable>
        </View>
        <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
            <Pressable style={styles.overlay} onPress={() => setVisible(false)}>
                <SheetBackdrop />
                <Pressable onPress={() => {}} style={[styles.calendar, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <PaymentRangeCalendar
                        key={`${selecting}-${draftStart}`}
                        startDate={draftStart}
                        endDate={selecting === 'start' ? null : period.end}
                        selectingType={selecting}
                        blockedPeriods={blockedPeriods}
                        onStartDateSelect={date => { setDraftStart(date); setError(''); setSelecting('end'); }}
                        onEndDateSelect={end => {
                            const next = { start: draftStart, end };
                            if (!validCollectionPaymentPeriod(next)) {
                                setError('End date must be on or after the start date.');
                                return;
                            }
                            onChange(next);
                            setVisible(false);
                        }}
                    />
                    {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>{error}</Text>}
                </Pressable>
            </Pressable>
        </Modal>
    </>;
}

const styles = StyleSheet.create({
    outer: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 4, paddingVertical: 2, marginBottom: 6, gap: 4 },
    date: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 8 },
    dateText: { fontSize: 12, fontWeight: '500' },
    arrow: { fontSize: 16, fontWeight: '700' },
    overlay: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
    calendar: { borderRadius: 16, padding: 12, borderWidth: 1 },
    error: { fontSize: 12, marginTop: 8, textAlign: 'center' },
});
