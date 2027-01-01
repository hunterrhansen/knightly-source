import {
  createContext,
  type PropsWithChildren,
  useContext,
  useState,
} from 'react';

type Choice = { date: string; made: string };
type Selection = readonly [
  Choice | undefined,
  (choice: Choice | undefined) => void,
];
const SelectedDay = createContext<Selection | undefined>(undefined);

/** One chosen day for Today's page and its native header. */
export function SelectedDayProvider({ children }: PropsWithChildren) {
  const selection = useState<Choice>();
  return (
    <SelectedDay.Provider value={selection}>{children}</SelectedDay.Provider>
  );
}

/** The day Today shows. A new day starts on itself, whatever was chosen. */
export function useSelectedDay(today: string) {
  const own = useState<Choice>();
  const [choice, choose] = useContext(SelectedDay) ?? own;
  return {
    date: choice?.made === today ? choice.date : today,
    select: (date: string) =>
      choose(date === today ? undefined : { date, made: today }),
  };
}
