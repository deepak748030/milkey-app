import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MoreVertical } from 'lucide-react-native';
import { Pressable } from '@/components/ui/HapticPressable';

// Fixed column widths are shared by the header and every row. Content stays
// inside its own cell (and may wrap), rather than changing adjacent columns.
const columns = [
    { key: 'date', label: 'Date', width: 90 },
    { key: 'shift', label: 'Shift', width: 78 },
    { key: 'qty', label: 'Qty', width: 68 },
    { key: 'fat', label: 'Fat', width: 54 },
    { key: 'snf', label: 'SNF', width: 54 },
    { key: 'rate', label: 'Rate', width: 82 },
    { key: 'bonus', label: 'Bonus', width: 88 },
    { key: 'amount', label: 'Amt', width: 100 },
] as const;

type ColumnKey = typeof columns[number]['key'];
export type CollectionEntryTableRow = Record<ColumnKey, string> & {
    id: string;
    bonusColor?: string;
    onAction?: () => void;
};

type Props = {
    rows: CollectionEntryTableRow[];
    colors: any;
    showActions?: boolean;
};

const ACTION_WIDTH = 44;
const TABLE_PADDING = 6;
const TABLE_BORDER = 1;

export function CollectionEntriesTable({ rows, colors, showActions = false }: Props) {
    const tableWidth = columns.reduce((sum, column) => sum + column.width, 0)
        + (showActions ? ACTION_WIDTH : 0) + 2 * (TABLE_PADDING + TABLE_BORDER);
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator>
            <View style={[styles.table, { width: tableWidth, backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={[styles.tableHeader, { backgroundColor: colors.primary }]}>
                    {columns.map(column => (
                        <View key={column.key} style={[styles.cell, { width: column.width }]}>
                            <Text style={styles.th}>{column.label}</Text>
                        </View>
                    ))}
                    {showActions && <View style={{ width: ACTION_WIDTH }} />}
                </View>
                {rows.map(row => (
                    <View key={row.id} style={[styles.tr, { borderTopColor: colors.border }]}>
                        {columns.map(column => (
                            <View key={column.key} style={[styles.cell, { width: column.width }]}>
                                <Text style={[
                                    styles.td,
                                    { color: column.key === 'amount' ? colors.primary : column.key === 'bonus' && row.bonusColor ? row.bonusColor : colors.foreground },
                                    column.key === 'shift' && { textTransform: 'capitalize' },
                                    column.key === 'amount' && { fontWeight: '700' },
                                ]}>{row[column.key]}</Text>
                            </View>
                        ))}
                        {showActions && (
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Actions for ${row.date} ${row.shift}`}
                                style={styles.action}
                                onPress={row.onAction}
                            >
                                <MoreVertical size={18} color={colors.mutedForeground} />
                            </Pressable>
                        )}
                    </View>
                ))}
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    table: { borderWidth: TABLE_BORDER, borderRadius: 8, overflow: 'hidden' },
    tableHeader: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: TABLE_PADDING },
    tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: TABLE_PADDING, borderTopWidth: 1 },
    cell: { paddingHorizontal: 3 },
    th: { fontSize: 11, fontWeight: '700', color: '#fff', textAlign: 'center' },
    td: { fontSize: 11, textAlign: 'center' },
    action: { width: ACTION_WIDTH, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
