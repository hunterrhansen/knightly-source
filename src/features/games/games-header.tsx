import { Stack } from 'expo-router';
import { type RefObject, useCallback, useLayoutEffect, useRef } from 'react';
import type { SearchBarCommands } from 'react-native-screens';
import type { GameFilters } from '../../lib/api/progress-contract';
import { useTheme } from '../../theme/theme';
import { NavigationHeader } from '../../ui';
import { scopeOptions } from './games-controls-types';
import { filterChoices, filterKeys } from './games-presentation';

/** The navigation bar of Games: its native search and its filter menu. */
export function GamesHeader({
  search,
  onSearch,
  filters,
  filterCount,
  connected,
  onFilter,
  onClear,
  onAccounts,
}: {
  search: string;
  onSearch: (value: string) => void;
  filters: GameFilters;
  filterCount: number;
  connected?: boolean;
  onFilter: (key: keyof GameFilters, value?: string) => void;
  onClear: () => void;
  onAccounts: () => void;
}) {
  const { theme } = useTheme();
  const field = useSearchField(search, onSearch);
  return (
    <>
      <NavigationHeader title="Games" />
      <Stack.SearchBar
        ref={field.ref}
        placeholder="Opponent or opening"
        autoCapitalize="none"
        // A magnifying glass at the bar's end that opens into the field (iOS 26;
        // earlier versions show the field there). Never in a bottom toolbar: the
        // tab bar is there.
        placement="integratedButton"
        allowToolbarIntegration={false}
        hideWhenScrolling={false}
        obscureBackground={false}
        tintColor={theme.colors.brandText}
        textColor={theme.colors.ink}
        onChangeText={field.onChangeText}
      />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Menu
          icon={
            filterCount
              ? 'line.3.horizontal.decrease.circle.fill'
              : 'line.3.horizontal.decrease'
          }
          accessibilityLabel={
            filterCount ? `Filters, ${filterCount} active` : 'Filters'
          }
        >
          <Stack.Toolbar.Menu inline title="Show games">
            {scopeOptions.map((option) => (
              <Stack.Toolbar.MenuAction
                key={option.value}
                isOn={(filters.slips ?? 'all') === option.value}
                onPress={() =>
                  onFilter(
                    'slips',
                    option.value === 'all' ? undefined : option.value,
                  )
                }
              >
                {option.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
          {filterKeys.map((key) => (
            <Stack.Toolbar.Menu key={key} title={filterChoices[key].title}>
              {filterChoices[key].options.map((option) => (
                <Stack.Toolbar.MenuAction
                  key={option.value}
                  isOn={current(filters, key) === option.value}
                  onPress={() => onFilter(key, option.value || undefined)}
                >
                  {option.label}
                </Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
          ))}
          <Stack.Toolbar.Menu inline>
            {filterCount > 0 && (
              <Stack.Toolbar.MenuAction icon="xmark.circle" onPress={onClear}>
                Clear filters
              </Stack.Toolbar.MenuAction>
            )}
            <Stack.Toolbar.MenuAction
              icon="arrow.triangle.2.circlepath"
              onPress={onAccounts}
            >
              {connected === false ? 'Connect account' : 'Accounts & sync'}
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    </>
  );
}

function current(filters: GameFilters, key: (typeof filterKeys)[number]) {
  const value = filters[key] ?? '';
  return key === 'range' && value === 'all' ? '' : value;
}

/** UIKit owns the field's text. This writes to it only when the search changed
 * elsewhere (a link from Progress, View all games), never over typing. */
function useSearchField(search: string, onSearch: (value: string) => void) {
  const shown = useRef('');
  const wanted = useRef(search);
  const commands = useRef<SearchBarCommands | null>(null);
  const sync = useCallback(() => {
    if (!commands.current || shown.current === wanted.current) return;
    shown.current = wanted.current;
    commands.current.setText(wanted.current);
  }, []);
  // The bar mounts after this screen does, so it also syncs when it arrives.
  const attach = useCallback(
    (bar: SearchBarCommands | null) => {
      commands.current = bar;
      sync();
    },
    [sync],
  );
  useLayoutEffect(() => {
    wanted.current = search;
    sync();
  }, [search, sync]);
  const onChangeText = useCallback(
    (event: { nativeEvent: { text: string } }) => {
      const { text } = event.nativeEvent;
      shown.current = text;
      wanted.current = text;
      onSearch(text);
    },
    [onSearch],
  );
  return {
    // The bar accepts a callback ref; its type only names the object kind.
    ref: attach as unknown as RefObject<SearchBarCommands | null>,
    onChangeText,
  };
}
