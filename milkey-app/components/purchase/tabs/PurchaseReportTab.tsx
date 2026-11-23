import React from 'react';
import { View, Text, FlatList, ActivityIndicator, ScrollView, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { Pressable } from '@/components/ui/HapticPressable';
import { TextInput } from '@/components/ui/HapticTextInput';
import { User, ChevronDown, X, FileText, Printer, Download, Calendar as CalendarIcon, Search, Check, Droplets } from 'lucide-react-native';
import { DateRangePicker } from '@/components/DateRangePicker';
import { reportSummaryNumber } from '@/lib/purchaseReportSummary';

// Ponytail reusable — single source, no duplication, no UI change
export function PurchaseReportTab(props:any){
  const { s, colors, t, isDark, selectedReportFarmer, setSelectedReportFarmer, reportFarmerFilter, reportStartDate, reportEndDate, setReportStartDate, setReportEndDate, filteredReportTotals, filteredReportBonus, filteredReportCollections, reportLoading, reportError, reportCollections, reportTotalCount, reportFarmerCodeSearch, setReportFarmerCodeSearch, reportFarmers, reportFarmerSearchLoading, reportFarmerSearchError, setShowReportFarmerModal, showReportFarmerModal, handleReportBatchPrint, handleFullSummaryPrint, handleShortSummaryPrint, handleExportReportPdf, setPrintSource, isPrinting, formatDateStr, formatDate } = (props as any).ctx || props;
  const reportUnavailable = reportLoading || !!reportError || !reportStartDate || !reportEndDate || !filteredReportCollections.length || reportTotalCount > reportCollections.length;
  return (
        <View>
            {/* Farmer Picker */}
            <Pressable style={s.reportFarmerPicker} onPress={() => setShowReportFarmerModal(true)}>
                <User size={16} color={colors.primary} />
                <Text style={s.reportFarmerText} numberOfLines={1}>
                    {selectedReportFarmer ? `${selectedReportFarmer.code} - ${selectedReportFarmer.name}` : 'Enter farmer code'}
                </Text>
                {reportFarmerFilter ? (
                    <Pressable onPress={() => setSelectedReportFarmer(null)} hitSlop={6}>
                        <X size={14} color={colors.destructive} />
                    </Pressable>
                ) : (
                    <ChevronDown size={16} color={colors.mutedForeground} />
                )}
            </Pressable>

            {/* Date Range Selector */}
            <DateRangePicker
                startDate={reportStartDate || null}
                endDate={reportEndDate || null}
                onStartDateChange={setReportStartDate}
                onEndDateChange={setReportEndDate}
            />

            {/* Report Summary */}
            {reportStartDate && reportEndDate && (
                <View style={s.reportSummaryCard}>
                    <View style={s.reportSummaryRow}>
                        <View style={s.reportSummaryItem}>
                            <Text style={s.reportSummaryValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{reportSummaryNumber(filteredReportTotals.quantity, 0, 3)} L</Text>
                            <Text style={s.reportSummaryLabel} numberOfLines={1}>Quantity</Text>
                        </View>
                        <View style={s.reportSummaryDivider} />
                        <View style={s.reportSummaryItem}>
                            <Text style={[s.reportSummaryValue, { color: colors.primary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>₹{reportSummaryNumber(filteredReportTotals.quantity > 0 ? filteredReportTotals.amount / filteredReportTotals.quantity : 0, 2)}</Text>
                            <Text style={s.reportSummaryLabel} numberOfLines={1}>Avg Rate</Text>
                        </View>
                        <View style={s.reportSummaryDivider} />
                        <View style={s.reportSummaryItem}>
                            <Text style={[s.reportSummaryValue, { color: colors.primary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>₹{reportSummaryNumber(filteredReportTotals.amount)}</Text>
                            <Text style={s.reportSummaryLabel} numberOfLines={1}>Amount</Text>
                        </View>
                        <View style={s.reportSummaryDivider} />
                        <View style={s.reportSummaryItem}>
                            <Text style={[s.reportSummaryValue, { color: colors.primary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{filteredReportBonus == null ? '--' : `₹${reportSummaryNumber(filteredReportBonus)}`}</Text>
                            <Text style={s.reportSummaryLabel} numberOfLines={1}>Bonus</Text>
                        </View>
                    </View>
                </View>
            )}

            {reportStartDate && reportEndDate && !reportLoading && !reportError && filteredReportBonus == null && (
                <Text style={s.reportCapNote}>Bonus total unavailable for this range. Select a smaller date range.</Text>
            )}

            {/* Print & Export Buttons */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                    style={[s.exportReportBtn, { flex: 1, backgroundColor: colors.primary }, (isPrinting || reportUnavailable) && { opacity: 0.6 }]}
                    onPress={() => {
                        setPrintSource('report');
                        if (!reportFarmerFilter) {
                            handleReportBatchPrint('full');
                        } else {
                            handleFullSummaryPrint('report');
                        }
                    }}
                    disabled={isPrinting || reportUnavailable}
                >
                    {isPrinting ? <ActivityIndicator size={16} color="#fff" /> : <FileText size={16} color="#fff" />}
                    <Text style={s.exportReportBtnText}>Full Summary</Text>
                </Pressable>
                <Pressable
                    style={[s.exportReportBtn, { flex: 1, backgroundColor: '#f59e0b' }, (isPrinting || reportUnavailable) && { opacity: 0.6 }]}
                    onPress={() => {
                        setPrintSource('report');
                        if (!reportFarmerFilter) {
                            handleReportBatchPrint('short');
                        } else {
                            handleShortSummaryPrint('report');
                        }
                    }}
                    disabled={isPrinting || reportUnavailable}
                >
                    {isPrinting ? <ActivityIndicator size={16} color="#fff" /> : <Printer size={16} color="#fff" />}
                    <Text style={s.exportReportBtnText}>Short Summary</Text>
                </Pressable>
            </View>
            <Pressable disabled={reportUnavailable} style={[s.exportReportBtn, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }, reportUnavailable && { opacity: 0.6 }]} onPress={handleExportReportPdf}>
                <Download size={16} color={colors.primary} />
                <Text style={[s.exportReportBtnText, { color: colors.foreground }]}>Download PDF</Text>
            </Pressable>

            {/* Row-cap note: the totals above always cover the full range, the table
                below renders the newest rows (capped) — say so instead of staying silent */}
            {!reportLoading && reportStartDate && reportEndDate && reportTotalCount > reportCollections.length && (
                <Text style={s.reportCapNote}>
                    Showing latest {reportCollections.length} of {reportTotalCount} entries — select a smaller date range to see and print all entries.
                </Text>
            )}

            {/* Report Table */}
            {reportLoading ? (
                <View style={s.emptyBox}><ActivityIndicator color={colors.primary} /></View>
            ) : reportError ? (
                <View style={s.emptyBox}><Text style={s.emptyText}>{reportError}</Text></View>
            ) : filteredReportCollections.length === 0 && reportStartDate && reportEndDate ? (
                <View style={s.emptyBox}>
                    <Droplets size={24} color={colors.border} />
                    <Text style={s.emptyText}>No data for selected period</Text>
                </View>
            ) : !reportStartDate || !reportEndDate ? (
                <View style={s.emptyBox}>
                    <CalendarIcon size={24} color={colors.border} />
                    <Text style={s.emptyText}>Select date range to view report</Text>
                </View>
            ) : (
                <View style={s.tableWrap}>
                    <View style={s.tHead}>
                        <Text style={[s.tHeadText, s.entryCell1]}>{t.common.code}</Text>
                        <Text style={[s.tHeadText, { flex: 0.7, textAlign: 'center' }]}>Date/S</Text>
                        <Text style={[s.tHeadText, s.entryCell2]}>{t.purchase.milk}</Text>
                        <Text style={[s.tHeadText, s.entryCell2]}>{t.purchase.fat}</Text>
                        <Text style={[s.tHeadText, s.entryCell2]}>{t.purchase.snf}</Text>
                        <Text style={[s.tHeadText, s.entryCell2]}>{t.common.rate}</Text>
                        <Text style={[s.tHeadText, s.entryCell2]}>Bonus</Text>
                        <Text style={[s.tHeadText, s.entryCell3]}>{t.purchase.amt}</Text>
                    </View>
                    {filteredReportCollections.map((item, index) => {
                        const d = new Date(item.date);
                        const dateStr = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
                        const shiftLetter = item.shift === 'morning' ? 'M' : item.shift === 'evening' ? 'E' : '';
                        const dateLabel = shiftLetter ? `${dateStr}-${shiftLetter}` : dateStr;
                        return (
                            <View key={item._id} style={[s.entryRow, index % 2 !== 0 && { backgroundColor: isDark ? colors.muted + '30' : '#f8fafc' }]}>
                                <View style={[s.entryCell1, { alignItems: 'center' }]}>
                                    <Text style={[s.entryCellText, { color: colors.primary, fontWeight: '700', textAlign: 'center' }]}>{item.farmerCode || '-'}</Text>
                                    <Text style={[s.entrySubText, { textAlign: 'center' }]} numberOfLines={1}>{item.purchaseFarmer?.name || ''}</Text>
                                </View>
                                <Text style={[s.entryCellText, { flex: 0.7, textAlign: 'center', fontSize: 9 }]}>{dateLabel}</Text>
                                <Text style={[s.entryCellText, s.entryCell2, { textAlign: 'center' }]}>{item.quantity}</Text>
                                <Text style={[s.entryCellText, s.entryCell2, { textAlign: 'center' }]}>{item.fat || '-'}</Text>
                                <Text style={[s.entryCellText, s.entryCell2, { textAlign: 'center' }]}>{(item as any).snf || '-'}</Text>
                                <Text style={[s.entryCellText, s.entryCell2, { textAlign: 'center' }]}>{item.rate}</Text>
                                <Text style={[s.entryCellText, s.entryCell2, { textAlign: 'center', color: Number((item as any).bonusAmount) > 0 ? colors.primary : colors.mutedForeground }]}>
                                    {Number((item as any).bonusAmount) > 0 ? `₹${Number((item as any).bonusAmount).toFixed(0)}` : '-'}
                                </Text>
                                <Text style={[s.entryCellText, s.entryCell3, { color: colors.primary, fontWeight: '700', textAlign: 'center' }]}>₹{item.amount.toFixed(0)}</Text>
                            </View>
                        );
                    })}
                    <View style={s.tFootRow}>
                        <Text style={[s.tFootText, s.entryCell1]}>{t.common.total} ({filteredReportCollections.length})</Text>
                        <Text style={[s.tFootText, { flex: 0.7 }]}></Text>
                        <Text style={[s.tFootText, s.entryCell2]}>{filteredReportTotals.quantity.toFixed(1)}</Text>
                        <Text style={[s.tFootText, s.entryCell2]}></Text>
                        <Text style={[s.tFootText, s.entryCell2]}></Text>
                        <Text style={[s.tFootText, s.entryCell2]}></Text>
                        <Text style={[s.tFootText, s.entryCell2, { color: colors.primary }]}>
                            {filteredReportBonus == null ? '--' : filteredReportBonus > 0 ? `₹${reportSummaryNumber(filteredReportBonus)}` : ''}
                        </Text>
                        <Text style={[s.tFootText, s.entryCell3, { color: colors.primary }]}>₹{filteredReportTotals.amount.toFixed(0)}</Text>
                    </View>
                </View>
            )}

            {/* Report Farmer Select Modal */}
            <Modal visible={showReportFarmerModal} animationType="slide" transparent onRequestClose={() => setShowReportFarmerModal(false)}>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
                    <View style={s.modalOverlay}>
                        <Pressable style={{ flex: 1 }} onPress={() => setShowReportFarmerModal(false)} />
                        <View style={[s.modalSheet, { maxHeight: '85%' }]}>
                            <View style={s.modalHandle} />
                            <View style={s.modalHeader}>
                                <Text style={s.modalTitle}>Select Farmer for Report</Text>
                                <Pressable onPress={() => setShowReportFarmerModal(false)}><X size={18} color={colors.foreground} /></Pressable>
                            </View>

                            {/* Code-only search input */}
                            <View style={s.searchRow}>
                                <Search size={14} color={colors.mutedForeground} />
                                <TextInput
                                    style={s.searchInput}
                                    value={reportFarmerCodeSearch}
                                    onChangeText={(v) => setReportFarmerCodeSearch(v.replace(/\s/g, '').toUpperCase())}
                                    placeholder="Enter farmer code"
                                    placeholderTextColor={colors.mutedForeground}
                                    autoCapitalize="characters"
                                    keyboardType="default"
                                    returnKeyType="search"
                                    autoFocus
                                    onSubmitEditing={() => {
                                        const q = reportFarmerCodeSearch.trim();
                                        if (!q) return;
                                        const match = reportFarmers.find(c => String(c.code).toUpperCase() === q);
                                        if (match) {
                                            setSelectedReportFarmer(match);
                                            setReportFarmerCodeSearch('');
                                            setShowReportFarmerModal(false);
                                        }
                                    }}
                                />
                                {reportFarmerCodeSearch.length > 0 && (
                                    <Pressable onPress={() => setReportFarmerCodeSearch('')} hitSlop={8}>
                                        <X size={14} color={colors.mutedForeground} />
                                    </Pressable>
                                )}
                            </View>

                            <FlatList
                                data={reportFarmers}
                                keyExtractor={item => item._id}
                                keyboardShouldPersistTaps="handled"
                                renderItem={({ item }) => (
                                    <Pressable
                                        style={[s.custListItem, { paddingHorizontal: 12 }]}
                                        onPress={() => {
                                            setSelectedReportFarmer(item);
                                            setReportFarmerCodeSearch('');
                                            setShowReportFarmerModal(false);
                                        }}
                                    >
                                        <View style={s.custListAvatar}>
                                            <Text style={s.custListAvatarText}>{item.code}</Text>
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={s.custListName}>{item.name}</Text>
                                            {item.mobile ? <Text style={s.custListSub}>{item.mobile}</Text> : null}
                                        </View>
                                        {(reportFarmerFilter === item._id || reportFarmerFilter === item.code) && <Check size={16} color={colors.primary} />}
                                    </Pressable>
                                )}
                                ListEmptyComponent={
                                    <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                                        <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
                                            {reportFarmerSearchLoading ? 'Searching…' : reportFarmerSearchError || (reportFarmerCodeSearch ? 'No farmer with this code' : 'No farmers')}
                                        </Text>
                                    </View>
                                }
                                contentContainerStyle={{ paddingHorizontal: 6, paddingBottom: 24 }}
                                showsVerticalScrollIndicator={false}
                            />
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </View>
  );
}
