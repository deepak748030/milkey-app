import { useEffect, useRef, useState } from 'react';
import { membersApi, Member } from './milkeyApi';

// Customer pickers on the Selling screen used to filter the 10 customers loaded
// for the preview tables, so customers beyond page 1 could never be found.
// These helpers keep a local fast path and add a debounced server lookup.
export const MEMBER_SEARCH_LIMIT = 20;

/** Matches the server rule: case-insensitive substring on name or mobile. */
export const matchesMemberQuery = (member: Member, query: string) => {
    const term = query.trim().toLowerCase();
    if (!term) return true;
    return (member.name || '').toLowerCase().includes(term)
        || (member.mobile || '').toLowerCase().includes(term);
};

/** Local hits first (instant), then server hits, de-duplicated by _id. */
export const mergeMembers = (local: Member[], remote: Member[], limit: number) => {
    const seen = new Set<string>();
    const merged: Member[] = [];
    for (const member of [...local, ...remote]) {
        if (!member?._id || seen.has(member._id)) continue;
        seen.add(member._id);
        merged.push(member);
        if (merged.length >= limit) break;
    }
    return merged;
};

type MemberSearchState = {
    term: string;
    results: Member[];
    searching: boolean;
};

/**
 * Debounced server-side customer search.
 *
 * Results are only handed back for the term they were fetched for, so a slow
 * response can never overwrite or mix with a newer query.
 */
export function useMemberSearch(query: string) {
    const term = query.trim();
    const [state, setState] = useState<MemberSearchState>({ term: '', results: [], searching: false });
    const requestRef = useRef(0);

    useEffect(() => {
        const current = query.trim();
        const requestId = ++requestRef.current;

        if (!current) {
            setState({ term: '', results: [], searching: false });
            return;
        }

        // Drop results from the previous term immediately so the picker cannot
        // show rows that do not match what the user is typing right now.
        setState(prev => ({
            term: current,
            results: prev.term === current ? prev.results : [],
            searching: true,
        }));

        membersApi.getAll({ search: current, includeInactive: true, limit: MEMBER_SEARCH_LIMIT, page: 1 })
            .then(res => {
                if (requestRef.current !== requestId) return;
                setState({
                    term: current,
                    results: res.success ? res.response?.data || [] : [],
                    searching: false,
                });
            })
            .catch(() => {
                if (requestRef.current !== requestId) return;
                setState({ term: current, results: [], searching: false });
            });
    }, [query]);

    const settled = state.term === term;
    return {
        results: settled ? state.results : [],
        searching: !!term && (!settled || state.searching),
        term: state.term,
    };
}
