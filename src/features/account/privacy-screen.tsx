import { Link } from 'expo-router';
import { Text } from 'react-native';
import { useFoundation } from '../../lib/auth/auth-provider';
import { Body, Page, useFoundationStyles } from '../../ui';

const sources = [
  {
    label: 'GNU General Public License v3',
    url: 'https://www.gnu.org/licenses/gpl-3.0.html',
  },
  {
    label: 'Stockfish.js 19 source',
    url: 'https://github.com/nmrugg/stockfish.js/tree/v19.0.1',
  },
  {
    label: 'Stockfish source',
    url: 'https://github.com/official-stockfish/Stockfish',
  },
  {
    label: 'Chess pieces from Lichess',
    url: 'https://github.com/lichess-org/lila/tree/master/public/piece',
  },
  {
    label: 'CC BY-NC-SA 4.0',
    url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  },
  {
    label: 'CC BY 4.0',
    url: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    label: 'CC BY-SA 3.0',
    url: 'https://creativecommons.org/licenses/by-sa/3.0/',
  },
] as const;

export function PrivacyScreen({ inAccount = false }: { inAccount?: boolean }) {
  const foundationStyles = useFoundationStyles();
  const { contact } = useFoundation();
  return (
    <Page safeArea title="Privacy and licences">
      <Body>
        Knightly uses Clerk for account sign-in. Your games, analysis, practice
        and review progress are kept on this device and in your account online.
        To import games, this device asks Chess.com and Lichess for the public
        games of the accounts you connect. It also saves those accounts’ ratings
        once a day. If you sign in to Lichess to count your solved puzzles, this
        device reads your puzzle activity, saves your Lichess name, the total
        and your newest 5,000 results (puzzle, date, rating, themes and whether
        you solved it) to your account, then ends that access.
      </Body>
      <Body>
        Offline study saves the date, game position, time and number solved on
        this device. Guest study is shared by anyone using this device profile.
        When account sync is enabled, signed-in study totals and session IDs
        also go to Supabase. Guest activity stays on this device.
      </Body>
      <Body>
        Answers to positions from your games are saved on this device, then sent
        to your account when you are online. Signing out removes your account’s
        data from this device, except answers that could not be sent yet.
      </Body>
      <Body>
        Opening practice saves your answers and review dates on this device
        only. Everyone using this device profile shares them, and signing out
        keeps them.
      </Body>
      {contact && <Body>Questions: {contact}</Body>}
      <Body>
        Full product privacy information will be finalized before public
        release.
      </Body>
      {/* GPL-3.0 §4–6: the notice, no-warranty and the corresponding source. */}
      <Body>
        Game review evaluates the side lines you play with Stockfish.js 19 Lite,
        which runs on your device. Stockfish is by T. Romstad, M. Costalba, J.
        Kiiski, G. Linscott and other contributors; Stockfish.js is published by
        Chess.com, LLC. It is free software under the GNU General Public
        License, version 3: you may share and change it under that licence, and
        it comes with no warranty.
      </Body>
      {/* Each licence asks for the author, the licence and that we changed it. */}
      <Body>
        Chess pieces: Staunty, Gioco and Maestro by sadsnake1 and Cooke by
        fejfar (CC BY-NC-SA 4.0); Papercut by Nikolay Anzarov (CC BY 4.0);
        Classic by Colin M.L. Burnett (CC BY-SA 3.0); Celtic and Spatial by
        Maurizio Monge (MIT); Chessnut by Alexis Luengas (Apache 2.0); RhosGFX
        by RhosGFX (CC0). Their files were simplified for Knightly; the artwork
        is unchanged.
      </Body>
      {sources.map(({ label, url }) => (
        <Link key={url} href={url} asChild>
          <Text style={foundationStyles.link}>{label}</Text>
        </Link>
      ))}
      {!inAccount && (
        <Link href="/" asChild>
          <Text style={foundationStyles.link}>Return to Knightly</Text>
        </Link>
      )}
    </Page>
  );
}
