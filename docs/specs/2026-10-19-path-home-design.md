# Daily practice home

Accepted. Today is one daily session, following
[Knightly direction](../knightly-direction.md): a curriculum built from the
learner's own games and repeated on a spaced schedule.

## The session

One card shows the position practice starts from, the total minutes, the steps in
order and one button. The steps, from `daily-session.ts`:

1. **Your mistakes**: the daily lesson's due and new positions, naming the skill it
   leans toward. On a day without positions, a new game to review takes its place.
2. **Openings**: due and new moves of openings the learner has started
   ([behavior](../opening-repertoires.md)).
3. **Master game**: the day's full game, resumed where it was left.

What is due comes first, so a short day still covers it. Puzzles join the list
once the app can serve them again. Each step says why it is there; a finished one
shows a check. The button opens the first unfinished step (Start, then Continue),
and pressing any step opens it directly. A streak at risk turns the button gold.

Connecting games and choosing a first opening are invitations: they are offered
in the list but never hold up the day. Openings and the master game stay available
while games are being analyzed, not connected or failing to load.

## Other days

A week strip (`StreakCalendar` with `selection`) sits above the card. Each day shows its
date over the streak's mark: the night's moon, a dashed blue ring for a freeze, a dash
for a missed day, today's dashed ring, or a dot for a day to come. Swiping or the arrows
change the week; the month's name or a downward pull opens the month over the card, and
choosing a day folds it. Browsing never
changes the chosen day. The page title names the day and **Today** returns to it: in
the header's streak place on native, in the page on web. A new day starts on itself.

- **A past day** is a read-only log: first answers right, opening moves, the master
  game, your games, and what the day did for the streak. Nothing opens from it, so a
  missed day cannot be filled in afterwards.
- **A coming day**, up to seven ahead, lists the positions and opening moves already
  scheduled for it and its master game, and says new mistakes join that morning.

`dayLog` answers both from the account's saved records on the device. Openings history
is stored per device, so a past day's openings show only where they were answered.

## Finished

"Done for today" shows how many positions were right, the streak, and when each
answer comes back. Options holds the puzzle theme and opening. One quiet button continues: a game waiting for review, more new
positions, or mate-in-one puzzles. The streak itself still follows the lesson alone.

## Layout and scope

Today is one screen (`Page` with `fill`): it scrolls only when its content cannot fit,
as with large text. Below 1000 px the card is one column, at most 480 px wide, and ends
where the screen does. The board shows as many whole ranks as fit and none below two;
the steps share what is left over. Wider, the whole board sits beside the list. Native
uses the shared page header with the streak and account in its toolbar; web shows the streak in the
page. Games, Progress and reminder settings live in their own places, not on Today.

No journey map, castles, posts, ranks, locks, character or landscape is part of
home. Old `/node` links return home. The daily review's plan, schedule and saved
history remain authoritative; the page only arranges them.
