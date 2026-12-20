// Procedural Web Audio. A car keeps its oscillator phases between frames and LAN snapshots.
(() => {
  'use strict';
  // Gear speeds and engine orders are illustrative, not engine dyno measurements.
  // A four-stroke cycle takes two crank revolutions; n * RPM / 120 pressure
  // pulses/second. Unequal branch lengths and bank pulse weights give each
  // car a recognisably different harmonic spectrum at the same RPM.
  const profiles = {
    zr27:{idle:920,red:7000,gears:[52,88,126,168,210,260],pulses:[1,.95,1.03,.96],phase:[0,.006,-.003,.004],bassy:.15,pipe:1},
    golf:{idle:800,red:6500,gears:[49,91,132,179,225,260],pulses:[1,.90,1.04,.95],phase:[0,.006,-.005,.008],bassy:.13,pipe:.83},
    m3:{idle:850,red:8000,gears:[54,94,139,185,232,285],pulses:[1,.93,1.04,.94,1.02,.97],phase:[0,-.003,.004,0,-.004,.003],bassy:.08,pipe:1.12},
    mustang:{idle:720,red:7100,gears:[63,105,151,199,247,290],pulses:[1.13,.72,1.10,.84,1.18,.77,1.10,.82],phase:[0,.011,-.009,.006,0,-.011,.006,-.006],bassy:.25,pipe:.72}
  };
  const profile = c=>Object.hasOwn(profiles,c.model)?profiles[c.model]:profiles.zr27;
  // CC0 acoustic texture — domasx2's loop_0.wav (OpenGameArt, 2011),
  // from a public domain recording, author's CC0 re-release confirmed:
  // https://opengameart.org/content/racing-car-engine-sound-loops
  // Original SHA256: 69d74b106509037ce547429e4c3f9ae906b0fffe88d0bb8b3b5a8b0cfc239048
  // Mono 11,025 Hz signed PCM8, DC/treble filtered, 20 ms cyclic crossfade.
  // Embedded for the same offline engine texture in both clients; not a
  // recording of the three named car models.
  const acousticPCM = [
    "W1tbW1xbXFxcXFxcXFxcW1tbW1tbXFxcXFxdXV5eX2BgYWFiY2RkZGRkZGJiYmFhYWBfXl1cW1paWVdWVVRTUlFQTk1LSkhHRUNCQUA+PTw7OTk3NjUzMS8v",
    "LiwsKyopKSkoJycmJSQjIiAfHhwbGhkYFxUTEhAPDg0NDAsKCQgGBQQCAf/9+/j39PLw7uzr6efl4+Lh393b2tjX1dTS0M/MysjFw8LAvry6uLa0s7Gwr62s",
    "q6qpqamoqKenp6ampaSjo6KioqKioaKio6OjpKSlpqeoqaqsra6wsrO2uLu9v8HExsnLzdDS1dbY2dvc3uDi4+Xn6ers7e/x9Pb4+v3/AgQGCAsOEBIUFhcZ",
    "Gx0eHyEjJCUmJigpKSoqKywsLS4uLi4uLzAwMDAwMTAwMC8vLzAwMDAxMjIzMzQ0NDU2Nzc4OTk6Ozw8PT9AQUJDRUZHR0hKS0tMTUxNTU5OT1BQUFBQT09O",
    "TUxMSklJR0ZFQ0JAPjw6ODUzMC4sKiglIyAdGxcVExANCgcFAgD++/j18/Du6+jl4uDd2tfV0s7Lx8XCvru4tbKvraqopaOhoJ6dm5qZmJeXlpWUkpKRkI+O",
    "jY2NjIyMjY2Njo6PkJGSk5SWl5manJ6go6aoq62wtLa5u7/BxMbIy83P0dPV2Nrc3+Lk5+rt8PP3+f3/AgUICg0PEhUXGBocHyEjJScpKi0vMDI0NDU2Nzc4",
    "ODk5Ojo6Ozs7Ozw8PD09Pj4+Pz9BQUJCQ0NDRERERUVGRkdHSUlKS0xNTk9QUVJSU1RUVFRVVlZWWFhYWVlaW1tbW1paWllYV1VVVFNSUU9OTEpJRkVDQD07",
    "ODUzMC0qJiMhHhsYFhMQDgoIBQMB/vv59vPx7+zp5+Ph3trX1NHOzMjFwr+8ube1tLGvrqyqqaempKOhoJ+enZybmpmYlpWUk5KRkZCPjo6PkJGSkpOUlpiZ",
    "m5yen6Gjpaepq62usbK0t7m7vL/BxMbIyszO0dPV2Nrc3+Hk5+ns7/H1+Pv+AgUJDA8SFBYYGhwdHyAiIyUnKCorLS8xMjQ1NjY4ODk7Oz09PT4+Pz4+Pj4+",
    "PT4+PT0+PT09PT4+Pz8/P0A/QEBBQkNDRERFRkZHSEhISUlLS0xMTU1OT09QUFBQUFBPT05NTEtKSUhHRURCQD8+PTw5NzUzMS4rKSYkIR4bGBYTEA4LCQYC",
    "//37+PTy7+3q6OXi4N3a19TSz8zKx8XDwb+9vLq4trSysa+trKqoqKalpKOioJ+enZybmpmYmJaWlZSUlJSTk5OTlJWWl5iamp2foaKkpqmqrK+wsrS3uLq8",
    "vsDCxcbIy87Q0tXX2tzf4ePl6Ovu8fT3+v0AAwYJCw4RExYYGh0eICIkJScoKistLjAxMjM0NTU2NjY3Nzg3ODc3Nzg3Nzg4ODc3NjY2NjY2NjY2NTU2NjY2",
    "Nzg5Ojs8PT9BQ0RFR0hJS0xNTk9PUFFRUlNUVVVWVldYWFhZWVlYWFZWVlZVVFRSUVFQTk1LSkhGREJBQD08Ozg2MzAtKicjHxwYFBANCQUC/vv39PHu6+jl",
    "4uDd2tfV0tDNycfDwL27uLWzsK6sqqinpaOioJ+dnJycm5uam5qamZiZmZmZmZmampucnZ6foKGho6Smp6mqra+xs7W4u72/wsXHyszP0tXX2dvd3+Lk5ufp",
    "6+3v8fP09vj5+/4AAgMFBwkLDQ8RExQWGBscHiAhIyQmJykqKywuLi8vMDAxMTIyMjMzNDQ1NTU1NTU0NDQ0NDQ1NTU1NTY2Nzc3ODg5Ojo6Ozw8PT0+Pj9A",
    "QUFCQ0NERUVGRkZHR0dHR0dHRkZGRURDQUA/Pj48Ozo4NzU0MzEvLSspJyUiIB0bGRUTEQ8MCQYEAv/9+/n39PLw7uzq6OXj4d7c2djV09DOy8nHxcPAvru5",
    "trOxrqyqp6WjoaCenZybmpqYl5aVlZSTkpKRkZGRkZGQkJCRkZGTlJWXmJqcnZ+goqSlp6mrrbCytbi7vsDDxsjLztHT1tjb3eDi5Ofp7O7x9Pb5/P8DBQgM",
    "DhIVFxocHyEjJicqLC4wMjM1Nzg5Ojs8PD09Pj4+Pj4/Pj4+Pj4+Pj4+Pj49Pj09PT09PT09PT0+Pj4/P0BAQUJCRERFRkdHSEpKS0xNTU5PUFBRUlNTU1RV",
    "VVVVVVVVVVRUUlJRUE9OTUxKSUhGRUNCQD48Ozg2NDEvLCkmIyEdGhcTEAwIBQL//Pr29PHu6+jm49/d2tfU0c7MycfEwb67ubazsa+tq6mopqSjoZ+fnZyb",
    "mpqZmZmZmZqampqbm5ubm5ucnZ6goaKkpqepq6yusLK0tri6vL7AwsTGx8nMzc/R09TX2dvc3uDi5Obo6ezu8fP1+Pr9/wIEBwkLDhASFRcZGxweHyEjJCYm",
    "KCkqKywtLjAxMjIzNDU2Nzk6Ojs8PD0+Pj4+Pj4+Pj4+Pj4+Pj4/Pz9AQEBAQEBAQEFBQUJCQkNEREVGR0hJSUpLS0xMTU5OTk5OT05OTk1NTEtJSEZFQ0E+",
    "PTs5NzY0MjAuKykmIyAdGxgVExANCgcEAv/8+fbz8O3q5+Ti397b2dfV09HPzcvKyMbFwsG/vbu6uLe1tLKwrqysqqinpqWkpKSjoqGhoaCgn5+fn56enp6e",
    "np+fn6ChoqOkpaaoqausrq+wsrS2t7m7vsDBw8XHycvNz9HS1NbY2tze4ePl5+rs7vHz9ff6/P4BAwUHCQwNDxERExUWGBobHSAiIyQmKCkqKywtLS4uLi8v",
    "MDAwMDAwMDAxMDAwMDExMC8vLy8vLy8uLi4vLy8wMDEyMzQ0NTY4OTo8PT9AQUJERERERUVGRkdHSEhJSUlJSUlJSUlISEdHR0dGRkVERENBQD8+PDs6OTc2",
    "NDIwLispJyUiHxwZFhMQDAoHBAH++vf18vDt6+nm5OLf3drX1dLPzMrHxMG/vLq4tbOwr66tq6qpqKempaWkpKOkpKOjo6Oio6OjpKSkpKWmp6ipqqyur7Cx",
    "s7S1t7i6vL7Aw8XHyszP0dPV2Nrd3+Hj5ufq7O/w8vT2+Pn7/gABAwYICgwODxETFRYYGhscHR4gISMjJCUnKCorLC0uMDAxMTIyMjIzMzMzMzQ0NTU1NDU1",
    "NDQ0NDQ0NTY2Njc4ODk5Ojw9Pj9AQUFDREVGR0dISUpLTE1NTk5PT09PT09PTk5NTU1MS0tKSEdGRUJBPz48Ojg2MzEvLCkmIyAcGRYSDwwKBwQB/vv49vLw",
    "7evo5ePh393a2NbV0tHPzcvJx8XCwL68uri1s7KwrqyrqainpaSkoqKhoKCfnp6enZ2dnJycnJybnJycm5ycnJ2en6Cho6Smp6iqrK6wsrS1t7m7vr/Bw8XG",
    "yczNz9HU1tnb3eDh5Obo6uzu8PL09/n7/QADBQgKDQ8RExYYGhweHyEjJCYnKCosLS8xMjM0NDU2Njc3Nzc4ODg4ODg5ODg4ODg4ODg4ODg5OTk5Ojo5Ojs7",
    "Ozw9PT4+P0BBQUFCQ0RFRUZGR0dHSEhJSUpKSktMTExNTU5OTk5OTU1MS0tJSUhGRURDQT89Ozk3NTMxLy0rKSclIiAdGxgVExANCgcFAv/9+vf18u/t6ujl",
    "4t/c2dbT0MzJxsPAvLm2tLKwrqyqqKimpaOhoJ+enp2dnJ2dnZycnJubm5ubmpubm5ydnp+goqSlpqiqrK2vsrO1t7m7vb/Bw8bIys3P0dTV2Nrd3uDi5Obo",
    "6uzu8PL09/j6/P4BAwYICw0PEhQXGRobHB0fICIjJCUmJygpKiorLC0uLy8wMTIzNDU1NjY2Njc4ODg4OTk6Ojs8PD09Pj5AQEFBQkNERUZGRkdHSElKSktM",
    "TU5QUFFRUlJTU1RUVFVWVlZWVlVVVFNRUE9NTEpIR0ZEQkE/PTs5NzUyMC0qJyQhHhoXFBEOCwgFAv/8+ff08O7r6ebk4d/d29nX1NPRzs3LycfFxMPBv769",
    "u7q4t7WzsrCvrayrqqmop6alpaSioqGhoaCfn56enp6dnZ2dnZ2en6ChoqOlpqeoqaqrra6vsLGztbe4ury9v8HCxcfIys3P0NLU1tfZ293f4eLl5+rt8PL1",
    "+Pv9/wEEBggJDA0QEhQWGBscHyEjJScoKSstLS8vMDEyMjMzNDQ1NTY3Nzg4ODg4OTk6Ojo7Ozw8PDw8PT09Pj4/QEBCQ0RFRkhJSUtLTE1OTk5PT1BQUFBQ",
    "UVFRUFFQUFBPT05NTEtLSUhIRkVCQT89PDo4NjQyMC0rKSclIiAeGxgVEg8MCQYC/vz49fLu7Onm49/d2tjV09DOy8nHxMK/vbu4tbOwr6yrqaempaSjoqGg",
    "n5+fn5+foJ+fn5+foKCgoKChoaKio6Slpaeoqaqrra6vsbKztri6vL2/wcTGyMvNz9HT1tjb3N/h5Obo6uzu7/L09vn7/QACBQgKDRARFBYZGx0eISMlJygq",
    "Ky0uMDEyMzQ2Nzc4OTo7Ozw8PT0+Pj9AQEFBQkJCQkFAQEA/Pz8/P0BAQEBAQUFBQUFDQ0RERUVGR0hJSktMTU5PUVJTVFVWVlVVVFVUVFNTU1NSUVBOTUxL",
    "SUhGRUNBQD47OTY0MS4rKCUiHhsYFRIPCwgEAP359vPw7Orn5OHf3NrX1NLPzMrHxcPBvry6uba0sbCtrKqpp6alo6KhoZ+enZycnJycnJ2dnZ6enZ6enp2e",
    "np6en5+goKGioqOkpaWmp6iqq6yusLGztba4ury+wMPFyMrMz9HS1NbY2tvd3+Hi5Obo6evs7vDy9Pf4+/3/AgQGCAoMDQ8RExUXGRsdICIkJygqLC4vMDIz",
    "MzQ1NjY3ODk5Ojs7PD09Pj4/QEFCQkJCQ0NDQ0NDQ0JDQ0RERUVGR0hISUpLTE1PT09QUFFRUlJSUlJSUlNTU1JTU1NSUlFRUFBOTU1MS0lIRkVDQT89PDo4",
    "NjQyMS4sKigmIyEeHBoXFBIQDQoIBgQB/vv49vTx7+zp5uTh39vZ1tPQzcrHxcLAvbu4trSysK6trKqpqKempaWkpKOioaCfn56enJuampmZmJeXmJiYmZqb",
    "nZ+goaOlp6iqq62vsbS1t7m7vsDDxcfKzM7R09bY297g4uXn6+3w8vX4+v0AAgQHCg0PEhQWGBodHiAhIyUmJygpKiwtLi8vLzAxMzQ1NjY3Nzg5Ojo7Ojo5",
    "OTk6Ojo6Ojo7Ozw7PDw8PT0+Pj4/QEFBQkNDREVFR0hJSkpLS0tMTExLS0pLSktKSkpKSkpJSEdHRkVEQ0JBQD48Ojg2NDIvLSsoJiQhHxwZFhMPDAgFAv/9",
    "+vf08u/t6+fl4uDd3NrZ1tTS0c/MysfFw8C+u7q4trSzsbCurauqqKempaWlpKOjo6KhoZ+gn56dnZycnZ2dnJycnJycnJycnJydnZ6foaOkpqiqrK2vsbO0",
    "trm6u72+wMLExcfJy8zO0NLV19nb3uDi5Ofo6+zv8vX3+fz/AgQHCgwPEhUXGRsdHiAiIyQnKCosLi8xMjQ2ODk6Oz0+Pj9AQUJDRERFRUZHR0hJSktLTE1O",
    "Tk5OT09PT09PUFFRUlNVVldYWltcXl9gYWJjY2VlZWVlZGNjY2JgX19eXVxbWllXVlRSUE5MSkhGRUNAPjw5NjQxLywpJyQhHxwZFhMQDQkGAwD8+PTw7enl",
    "4t/b19XRz83KyMXDwb++vLq4tbOxr62rqaako6GfnZybm5qZmZiYmJiYmJiYmJmYmJmZmpqam5ycnZ6goKGio6WmqKmqrK2vsLGytLa4ubu9v8HExsnMztHT",
    "1tjb3d/h5Obo6u3w8vX2+fv+AAIEBwkMDxEUFhkbHR8hIyUnKSosLS8xMzU2Njg6Ozw9PT4+Pz8/QEFBQkJEREVGR0dISEhHR0dGRkZGRkZGRUVFRUZGRkdH",
    "SElJSkxMTk5PUFFRUlNUVFVVVVZXV1dWVVVVVVRTUlFQT01MS0lIRkRCQD48Ojc1Mi8tKygmIh8cGRYTEA0KBwQB/vr39fPw7evp5uTh39za19TSz8zKyMXD",
    "wL+9u7i2tLGvrqyrqqinpqWkoqGfnp2bmpqZmZmZmJmYmJeYl5eXl5aXmJiYmJmZmpqbnJ2en6CjpKanqausrq+wsrO0trm7vb/CxMbIyszO0dPV2Nvc3+Dj",
    "5efp6+7x8/X5+/4BBAcLDRASFBcaHB4gIiQnKCstLjAxMzQ2ODk6Ozw9Pj8/QEFCQ0NEREVGR0dISUpKSkpKSUpJSUlKSkpKSktMTE1NTlBQUVJTVVVVV1dX",
    "WFhYWFhXV1dXVlVVVFRTVFNTUlFRUFBOTk1MSklHRkRCQD48Ojc1MjAtKiglIyAdGhcUEg8MCQUC//369/Ty7+zp5+Ti4N7c2djW1NLQzcvJx8XCwL68urm3",
    "tbKwr62sq6qop6alpKOioaGhoJ+enp6dnZ2cm5uampqampqbm5ucnZ6hoqOkpaanqKqrrK2vsLGys7W3ubu9v8HExsnMztHT1tja3d/g4+Xn6uzv8fT2+fz/",
    "AgQGCAoMDg8RExUXGBkbHR8iIyUmJykrLC4vMDEyMzQ0Njc5Ojs8PD0+PkBAQEBAQUFCQ0RFRUZHSEhISUpLS0xNTU5QUVJTU1RUVFVVVVVWVVZWVldXV1hX",
    "V1dWVlVVU1JRT05NS0lHRkNBPz06OTY0MC4rKSUiIBwZFRIOCwkFAwD9+vf18vDt6+jm4+De3NrX1tTRzszLyMbEwsC+vLu5t7a0s7Gwr62trKuqqamop6em",
    "paWlpKSko6KhoKCfn5+enZ2dnZ2dnp6foKGho6SmqKmrrK6wsrO1tri5u72+v8HDxcfJy8zP0dPW2Nrd3+Hj5efq7fDy9fj6/f8CBQgLDQ8SFBYYGhweHyAi",
    "IyYnKSstLjAyNDY3OTo7PD0+QEBAQUJDQ0NDRENERERERERERERERERFRUZGRkdISElKS0xNTlBRUlRVV1laXF1dXl9eX19fX19fX15dXl5eXV1cW1paWVhW",
    "VFNSUE1LSUdFQ0E+Ozk3NTIvLSspJiQhHxwZFhQRDgoHBAH++vf08O3p5+Pf3NnW1NHPzMrHxcLBv727ube1s7KwrqyrqqmnpqSjo6KhoaCfn5+fn56enp2d",
    "nZydnZycnJydnZ6en5+foaGipKWmp6iqq62usLKztbe4ury+wMPFyMrNz9LU1tja3N/h4+bn6evt7/H09fj5+/4AAwUHCQsNDxETFRgZGx0fIiQmKCssLjAx",
    "MzQ2Nzk6Ojs8PD4/QEFBQkJCRERERUVFRkZGRkZGR0dISElJSUpLTExMTU5OUFBQUVFSUlNTU1NTU1NTU1JSUlJRUVBPT05NTUxKSUhGREJBPz06ODYzMS8t",
    "KigmJCEfHBkXFRIPCwgGAgD9+vf08e/t6ujm4+Hf3dvZ19XS0M3LycjFw8G/vLu4t7W0s7KwrqyrqaelpKKgn52cmpmYl5eWlZSTkpGRkZCQkJCQkJCQkJGS",
    "k5OTlJaXmJmam52en6GipKWnqaqsrrCytbe5vL7Aw8XIys3Q0tXY293g4+bo6+7x9Pb5/f8CBgkMDxIVGBseICMlKCstLzI1Nzk7PD4/QUJERUZGR0hJSkpL",
    "S0tMTE1NTU9PUFFRUlJTU1NTU1NTU1NTU1NTVFRUVVVWV1hZWVpaWlxcXFxcXV1cXF1dXV5fX19fXl5dXFpZWFdVU1FPTUtIR0RBQD47OTc1MzIvLSspJyQh",
    "HhwYFhMQDQoHBAH9+vfz8Ozp5eLf3NrX1NHPzczKyMbDwsC+vLu6t7WzsbCtq6mopqWkoqGgn56dnJybm5qZmZiYmJiXmJiYmJiYmZqanJydnqCho6Wmp6mq",
    "q62vsLK0t7i5u72/wcLFxsjLztDS1dfa3d/i4+bo6uzv8PP19/r9/wIFCAoNDxETFRgaHR4gIiQmKCorLS8xMzQ1Njk7Oz0+Pj9BQUJCQ0NFRUVFRUZHR0dI",
    "SEhISUlKS0tMTU1OTlBQUlNTU1RVV1dYWVlZWlpbWlpbW1paWllZWllZWVlYV1dWVVNTUVBOTEpIRkRBPzw6NzQyMCwqJyQgHRkWEg8LBwMA/fn28/Hu6+fl",
    "4uDd2tjW09HPzMrIxsTBv727ube0srCtq6qopqWjoqGgnp6dnJybmpqZmZmZmJiYl5eXlpaWlpeXlpaWlpaWlpaXl5iYmZqcnaChoqSmqKqsrrCytLa4ury9",
    "wMLDxsjKzM7Q0tXX2dze3+Lk5+rs7vHz9vn8/wIFCAsOERMWGRseHyEjJSYoKiwvMTM1Nzk6PD4/QEJDQ0RERUVGR0dHR0hHR0hHR0hISEhHSEhHR0dHR0dG",
    "RkZHSEhJSkpLTE5QUVJTVFVVVldXV1dYWFhYWFhYVlZVVVRTU1JRUFBOTkxLSUhHRkRCQD89Ozk3NTMxLiwqKCYkIR8dGxgWExEPDAkGAwH9+vj18u/t6ufk",
    "4t/d2tfV09HOy8nHxcLAvbu5t7Wzsa6tq6qnpaSioaGfn56dnZ2dnJybm5ubm5uampmZmJiYmZmam5udnp+goqOlpqiqq62vsrS1t7m6vL/BxMfKzM7R1NbZ",
    "2t7g4uTn6ert7/L09vj6/f8CBAcKDA4QExYYGhseHyEkJigpKy0vMTM0NTc4Ojw9Pj4/QEJERUZHSUpLTE1OT09QUFFRUVBQUVBRUVFRUlJSUlNUVFVVVVZX",
    "V1dXWFhYWFhZWVlZWFhYV1dXV1ZVVVRTUlBPTUxKSUdFQkA+Ozk3NDEvKyglIyAdGhgVEg4LCAUC/vv39PHv7Onm4+Hf3drY1tXT0dDOzMrJx8XDwb+9u7m4",
    "trWzsrCvrayrqqimpaOhn56cmpmYl5WUk5OTkpGQkI+Pjo6Ojo2NjY6Ojo+PkJGSk5WWmJqbnJ6foqSlp6mrrK6ws7a4u77Bw8bJzM/S1Nja3N7h5Obp7O/x",
    "8/b6/QAEBgkMDxIVGBsdICIlJykrLS8xMzY4OTw+QEFCREVGR0hISUlKSktLTExMTU1NTU5OTk5OTk5OTk5NTU1NTExMTExMTU1OT09QUVJTVFVWV1hZWltb",
    "W1xcXFxdXV1dXVxdXFtaWllYVlVUU1BOTUtJRkRBPz06ODUzMS4sKigmIyEfHBkWExANCQUC//v49PHt6ebj4d3Z1tPRzszJx8TBwL68uri2tLGvrauqqKak",
    "oaCdnJuZl5aVlJOSkpKSkZGRkpKSkpOTk5SUlJWWlpeYmZqcnp+ho6aprK2vsbO1t7i7vsDBw8XHycvN0NLV19rc3+Hk5unr7e/x8/X3+fz+AAIEBwkMDhAS",
    "FRcZGx0fISMlJygqKy0uLzAyMzQ1Njc4OTs7PDw9Pj4/QEFCQ0RGRkdISUlJSUlJSktLTExNTU1OTk9PT09QUFJSUlNUVVZXWFhZWltcXF1dXV1dXV1dXVxc",
    "W1paWVhXVlRSUE5MSUdEQj88Ojc2MjAtKyclIh8bGRUSDwsIBQH++vf08e7q6OXi4N3b2NbU0tDNy8nHxcPBv769u7q4t7W0s7KxsK+urayrqainp6Wko6Kh",
    "oJ+fnp6enZybm5qZmpmZmZiZmZqampubnJydnZ6foaOlpqepqqytr7Cys7S2t7q8vsDCxMbHyczO0NLU1tjb3eDi5efq7O/x9Pf6/P8CBAcJDA4QExUXGRsd",
    "HyIkJigqLC8wMzU3ODk7PT0+P0BBQUFBQkJDQ0NEREVFRUVFRUVFRERERERERENDREREREVGRUZHSElKTE1PUFFSU1NUVFVWVlVVVVVVVFRUU1NSUlJRT05O",
    "TUtKSEdGREJAPjw7OTc1MzEvLiwpJyUjIR4cGRcVEhANCgcEAP369vPw7Onn4+Dd29jW1NHPzcvJx8XDwb+9ure0sq+sqqekoqCenJqYl5aVlJORkZCQkI+P",
    "jo6Ojo6Oj46Pj5CRk5SVlpeYmpudn6Cho6WnqKqsr7K0trm7vcDEx8rN0dTW2dve4eTn6ezv8fT2+fv9AAIEBwkLDxEUFxodHyIkJikrLC4wMjQ1Nzg6Ozw9",
    "Pj8/QEJDQ0RFRkZHR0hJSkpKS0tMTE1OTk5PT09PUFBRUVFSU1RUVFVXV1dXV1hZWltcXV1fYGFiYmNjY2RjZGNjY2NiYWBgXlxbWlhWVFFPTktIRkJAPTk3",
    "MzAtKSYjIB0bFxMPCwgEAP359vLu6+jl4d/b2NXSz83KyMbDwb+9uri2tbOxr62sqqinpaSjoqCfnp2cm5qamZiYl5aWlpaWlpaVlpaWlpaWlpeXl5eXl5eY",
    "l5mZmpqbnJ6foKKjpaeoq62vsbO1uLm7vb/AwsTGyMnKzM7Q0dTW19nb3N/g4+Tn6ezv8fT2+fv+AQMGCQwOERMVGBsdHiEjJScqLC8wMjU2ODo8PT9AQUNE",
    "REZGSElKS0tMTE1NTk9PT09PT1BQUFBQUE9QUFFQUFFTVFVVV1laXFxeX2BgYWJiYmJiYmJgYF9gX15dXVxaWVhXVlRUUlFPTkxLSkhHRUNBPz48Ojc0MjAt",
    "KykmJSMgHBoXFBEOCwgFAf78+fb08e/s6efl4t/e29nW09HPzMnGw8C8ubazsK2rqKWioJ6dnJqZmJeWlZSTkpKRkZGQj4+Pjo6OjY2Ojo6Oj5CQkZKUlZeZ",
    "mpyeoKKkpqiqra+xs7S3ubu+wcPGyczP0tXY2t3g4+bn6u3v8vT4+v0AAwYJDA8RFBYZGx0fICIkJigpKy0uLzEyNDU2ODk7PD0+P0FBQkJDQ0NEREVFRkZH",
    "R0dHSEhHR0dISEhJSUpKSktMTE1OUFFSU1NUVVZWV1dXVlZWVlZWVlVVVVRUVFNTUlFRUE9OTk1MSkhFQ0JAPjw6NzU0MS8tKickIR4aFxMPCwgEAf349fHu",
    "6ufl4t/d2tjW1NLQz83LycfFw8G/vbu5t7WzsK+trKqpqKempqSko6OioaGgn5+enZ2cnJycm5uamZmZmJiYmJiXl5iXmJmZmpqam5ucnZ+hoqSlpqepq6yt",
    "rrCxsrS1t7m7vb7AwsPFx8nLztDS09bY297g4uXo6+7y9fj8/wIGCQwPEhUXGh0gIiQmKSwvMTQ3OTw+QEJERUhJSkxOT1BQUVFSU1NTVFRUVVVVVlZWVldW",
    "VlZWVlZXV1dXWFhYWVlaW1tcXV5fYGFiY2NjZGRkZGNjY2JhYGBfXVxbWllYV1ZVVFJQT01MSUhGQ0E/PTo4NTQyMC4rKSYkIh8dGhgVExEODAkGA//8+fXy",
    "7uvo5uPg3tvY19TT0c/MysjHxcPBwL68ubi2s7Gvraupp6ako6OioqGgn56enZycnJycnJycnJycnJycnJ2enp+goqOlpaeoqqqsra+xsrO2uLq8vsDCxMfK",
    "zM/R09bZ293g4uTm6Ovu8PL19/n7/f8CBQcJCw4QEhUXGRsdHyAiJCYoKSssLi8yNDQ1Njc4OTk7PD0+P0BBQkRFRkdHSEhJSUpLTExMTE1OTU5OT09PT1BQ",
    "UlJUVVZVVldYWFlaWlpbW1xcXFxcXFtbWllYV1VUU1FQTUtJR0VCQD47Ojc1MzEuLCkmIyEeGxgVEhAMCAUB/fr28u/r6OXh39zZ19TSz83KyMbEwsC+vLq4",
    "trSysK+tq6mopqWkoqGgnp2cmpmYlpWUk5OSkpGQkJCRkZGRkZGRkpOTk5SUlJSVlZWWl5eYmZqbnJ2foaKkpaeoqqyusLK0tri5u73AwsXHycvN0NHU19ja",
    "3d/h5Obo6+7x8/f6/P4BBAYKDA8SFRgbHiEkJyksLjAzNTg5Oz5AQkNFRkdJSktMTE5OT1BRUlNTU1NTU1RUVFRTU1NTVFRUVFRTU1RUVFNUVFRUVFVVVlZW",
    "VldYWFlZWVlaWlpaWVhXV1ZVVVVUUlJSUVBQT05NS0lIRkVDQT8+PDo3NDIvLiwqKCUkISAeHBsZFxUSEA0LCAUDAP779/Xx7uvp5uPg3drY1dPRz83LycfG",
    "w8K/vby6uLe1s7Kwrq2rqqinpqSjoqKhoJ+fnp6cnJybmpqampmZmZmZmpubnJ2dnp+goqSlp6iqq6yusLK0tri5ury+wMLExsjKy83Q09XY2t3g4uTn6evt",
    "8PL09vj7/QACBQcKDA4QEhUXGRseICIkJykrLS8wMjM1Njg5Ozw9P0BBQkNERkdISUpKS0xMTU5OTk9PT09QUFBRUVFRUVFRUlJTU1JSUlFSUlNSUlFRUVBQ",
    "UFBQUFFQUE9PTk5OTUtKSUhHRURCQT48OTc0MS8tKigmIyIfHRoYFhQRDwwJBgQB//z69vTx7+3r6efm4+Hf3dva2NfU0tDOzMrIxsXDwsG/vr27uri3trW0",
    "s7KxsK6trKupqainp6alpaWkpaSjoqGhoKCgoKCgn5+foKGioqKjpKSlp6iqq62vr7Gztba4ury9v8HDxcfKy87P0dTW2dve4OLl5+ns7vHz9/n8AAMGCQwQ",
    "ExYZHB4hJCYpKy0wMjQ2OTs9P0JERkhKTE5QUlRVV1hZWlpaWw=="
  ].join('');
  const voices = new Map(), heard = new Map(), shots = new Set(), glassVoices = new Map();
  let ctx, master, noise, engineWaves, acoustic, blocks, glass, mix;
  let muted = false, blurred = false, unavailable = false;
  let engineLevel = 1, effectsLevel = 1, lastLocal = -Infinity, lastRemote = -Infinity, duck = 0, lastMixTime = NaN;
  const unit = x => Math.max(0, Math.min(1, x));
  const active = () => !muted && !blurred && !globalThis.document?.hidden;
  const targets = new WeakMap();
  function smooth(param, value, seconds = .04) {
    if (targets.get(param) === value) return;
    targets.set(param, value);
    param.setTargetAtTime(value, ctx.currentTime, seconds);
  }

  function gain(destination, level = 0) {
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(destination);
    return g;
  }

  function filter(type, hz, q, destination) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(destination);
    return f;
  }

  function pan(destination, position = 0) {
    if (!ctx.createStereoPanner) return destination;
    const node = ctx.createStereoPanner();
    node.pan.value = position;
    node.connect(destination);
    return node;
  }

  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  function soft(a,b,x){const t=unit((x-a)/(b-a));return t*t*(3-2*t);}

  function wave(harmonics) {
    return ctx.createPeriodicWave(new Float32Array(harmonics.length), new Float32Array(harmonics));
  }

  // Pressure train over one 720-degree cycle, bandlimited into a PeriodicWave.
  // Engine frequency is RPM/120, not an arbitrary fixed firing oscillator.
  function pressureWave(model, intake) {
    const length=512, partials=64, n=model.pulses.length;
    const table=new Float32Array(length), real=new Float32Array(partials+1), imag=new Float32Array(partials+1);
    for(let j=0;j<length;j++){
      const phase=j/length, scale=n/4;
      let p=model.bassy*Math.sin(2*Math.PI*2*phase);
      for(let i=0;i<n;i++){
        const age=phase-i/n-model.phase[i], d=(age-Math.floor(age))*scale;
        const attack=1-Math.exp(-d*430);
        const pulse=intake?attack*(Math.exp(-d*160)-.54*Math.exp(-d*42)):
          attack*(Math.exp(-d*60)-.38*Math.exp(-d*13));
        p+=model.pulses[i]*pulse;
      }
      if(intake)p+=.08*Math.sin(2*Math.PI*n*2*phase)+.045*Math.sin(2*Math.PI*n*3*phase);
      table[j]=p;
    }
    for(let h=1;h<=partials;h++){
      for(let j=0;j<length;j++){
        const theta=2*Math.PI*h*j/length;
        real[h]+=table[j]*Math.cos(theta)*2/length;
        imag[h]+=table[j]*Math.sin(theta)*2/length;
      }
    }
    return ctx.createPeriodicWave(real,imag);
  }

  function acousticLoop(){
    const bytes=globalThis.atob(acousticPCM);
    const buffer=ctx.createBuffer(1,bytes.length,11025), samples=buffer.getChannelData(0);
    for(let i=0;i<bytes.length;i++){
      const n=bytes.charCodeAt(i);
      samples[i]=(n<128?n:n-256)/128;
    }
    return buffer;
  }

  // Bake each cluster once. Even a shower of fragments uses just one buffer source.
  function glassSample(count, duration, shower = false) {
    const rate = 22050, buffer = ctx.createBuffer(1, Math.ceil(rate * duration), rate);
    const samples = buffer.getChannelData(0);
    for (let n = 0; n < count; n++) {
      const loose = shower && n >= 5;
      const delay = loose ? .075 + (n - 5 + Math.random()) * .014 :
        .03 + n * (shower ? .012 : .021) * (.78 + Math.random() * .22);
      const start = Math.floor(rate * delay);
      const hz = loose ? 2900 + Math.random() * 3800 : 1600 + Math.random() * 2200;
      const decay = loose ? 40 : 105;
      const level = n ? .72 * Math.exp(-2.6 * delay) : 1;
      const frames = Math.min(samples.length - start, 6 * rate / decay);
      for (let i = 0; i < frames; i++) {
        const t = i / rate;
        const snap = (Math.random() * 2 - 1) * Math.exp(-240 * t);
        const ring = Math.sin(2 * Math.PI * hz * t);
        samples[start + i] += (snap + ring * (loose ? .88 : .42)) * level *
          Math.exp(-decay * t) * Math.min(1, t * 4000);
      }
    }
    for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(samples[i]);
    return buffer;
  }

  function focusChanged() {
    if (!ctx) return;
    smooth(master.gain, active() ? .8 : 0, .01);
    if (!active()) stop();
    else if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  // User gestures can resume an interrupted context without changing the mute preference.
  function unlock() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context || unavailable) return;
    try {
      if (!ctx) {
        ctx = new Context({ latencyHint: 'interactive' });
        // Soft knee for overlapping impacts and a full starting grid. Keep headroom at the output.
        const limiter = ctx.createWaveShaper();
        limiter.curve = Float32Array.from({ length: 1025 }, (_, i) => {
          const x = i / 512 - 1;
          return x / (1 + .18 * x ** 4);
        });
        limiter.connect(ctx.destination);
        master = gain(limiter, active() ? .8 : 0);
        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        engineWaves=Object.fromEntries(Object.entries(profiles).map(([key,m])=>[key,[pressureWave(m,false),pressureWave(m,true)]]));
        acoustic=acousticLoop();
        blocks = wave([0, 0, .06, .1, .2, .37, .46, .52, .45, .36, .24, .15, .08]);
        glass = [null, glassSample(1, .12), glassSample(5, .21), glassSample(13, .35),
          glassSample(42, .79, true)];
        globalThis.document?.addEventListener('visibilitychange', focusChanged);
        globalThis.addEventListener?.('blur', () => { blurred = true; focusChanged(); });
        globalThis.addEventListener?.('focus', () => { blurred = false; focusChanged(); });
      }
      if (active() && ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch {
      unavailable = true;
      ctx?.close().catch(() => {});
      ctx = null;
    }
  }

  function mute(value) {
    muted = !!value;
    focusChanged();
  }

  function setLevels(engine = 1, effects = 1) {
    engineLevel = unit(engine);
    effectsLevel = unit(effects);
    if (!mix) return;
    smooth(mix.engine.gain, engineLevel, .015);
    smooth(mix.effects.gain, effectsLevel, .015);
    smooth(mix.ui.gain, effectsLevel, .015);
  }

  function mixer() {
    if (mix) return mix;
    const output = gain(master, 1), dry = gain(output, 1);
    const engine = gain(dry, engineLevel), effects = gain(dry, effectsLevel);
    // Three damped early reflections. No feedback, no tunnel echo on menu or countdown cues.
    const wet = gain(filter('lowpass', 2350, -2, output));
    for (const [seconds, side, amount] of [[.038, -.75, .36], [.063, .8, .29], [.114, 0, .16]]) {
      const tap = ctx.createDelay(.12);
      tap.delayTime.value = seconds;
      dry.connect(tap);
      tap.connect(gain(pan(wet, side), amount));
    }
    mix = { output, engine, effects, wet, ui: gain(output, effectsLevel) };
    return mix;
  }

  function bufferSource() {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    return source;
  }

  function vehicle(local, slot, c) {
    const key=Object.hasOwn(profiles,c.model)?c.model:"zr27", m=profiles[key];
    const enginePan = local ? mix.engine : pan(mix.engine);
    const roadPan = local ? mix.effects : pan(mix.effects);
    const edgePan = local ? pan(mix.effects) : roadPan;
    const motor = gain(enginePan), road = gain(roadPan), edge = gain(edgePan);
    const pipe = filter('lowpass', 400, .4, motor);
    const resonance = filter('peaking', key==='mustang'?105:key==='m3'?315:175, .85, pipe);
    if(resonance.gain) resonance.gain.value=key==='mustang'?3:2;
    const intakePipe=filter('bandpass',610, .6,motor);
    const air = bufferSource(), loops = [air];
    air.loop = true;
    air.start(0, Math.random());
    function oscillator(shape, destination) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(shape);
      osc.frequency.value = 32;
      osc.connect(destination);
      osc.start();
      loops.push(osc);
      return osc.frequency;
    }
    function band(destination, hz, q) {
      const amp = gain(destination);
      const f = filter('bandpass', hz, q, amp);
      air.connect(f);
      return { level: amp.gain, hz: f.frequency };
    }
    const induction = gain(intakePipe), kerb = gain(edge);
    const body = oscillator(engineWaves[key][0], resonance);
    const rasp = oscillator(engineWaves[key][1], induction);
    // One shared recording only under the human driver's synthesized engine;
    // rivals retain cheap, model-specific oscillators.
    let bed=null,bedGain=null;
    if(local){
      bed=ctx.createBufferSource();bed.buffer=acoustic;bed.loop=true;
      const low=filter('lowpass',760,.6,motor);bedGain=gain(low);
      bed.connect(bedGain);bed.start();loops.push(bed);
    }
    const bumps = oscillator(blocks, kerb);
    const grit = band(pipe, 340, 1.4), surface = band(road, 290, .75);
    const rush = band(road, 520, .67), tyre = band(road, 1100, 14), texture=band(road, 460, 2.1);
    const jet = band(road, 1900, 2), scrape = band(edge, 1650, .95);
    const metal = band(edge, 2620, 18);
    const ambience = local ? band(road, 360,.55) : null;
    const gravel = local ? band(edge, 530,.8) : null;
    return { motor, road, edge, enginePan, roadPan, edgePan, pipe, induction, kerb,
      body, rasp, bumps, grit, surface, texture, rush, tyre, jet, scrape, metal, loops, bed, bedGain, resonance,intakePipe, ambience, gravel, m,key,
      tuning: local ? 1 : .93 + ((slot * 3) % 7) * .024,
      gear: 0, shifted: -Infinity, down: false, started: false, rpm:m.idle, load:.16, time:NaN, lift:0, gas:false };
  }

  function retire(voice) {
    for (const out of [voice.motor, voice.road, voice.edge]) smooth(out.gain, 0, .014);
    for (const source of voice.loops) source.stop(ctx.currentTime + .09);
    globalThis.setTimeout?.(()=> {
      for(const out of [voice.motor,voice.road,voice.edge])out.disconnect?.();
      for(const source of voice.loops)source.disconnect?.();
    },150);
  }

  function stop() {
    if (!mix) return;
    const former=mix;
    smooth(former.output.gain, 0, .01);
    globalThis.setTimeout?.(()=>former.output.disconnect?.(),180);
    for (const voice of voices.values()) retire(voice);
    voices.clear();
    for (const shot of shots) shot.stop(ctx.currentTime + .06);
    shots.clear();
    glassVoices.clear();
    mix = null;
  }

  function resetRace() {
    stop();
    heard.clear();
    lastLocal = lastRemote = -Infinity;
    duck=0;lastMixTime=NaN;
  }

  // Distances are track metres. Wrapped offsets keep a lapped rival audible at the line.
  const gap = (s, length) => s - Math.round(s / length) * length;
  // Urban race coordinates are metric, independent of the previous circuit.
  const relativePosition=(c,me,length,side=0,forward=0)=>{
    if(Number.isFinite(c.cityX)&&Number.isFinite(me.cityX)){
      const h=c.heading||0,m=me.heading||0;
      const x=c.cityX-me.cityX+Math.cos(h)*side-Math.sin(h)*forward;
      const z=c.cityZ-me.cityZ-Math.sin(h)*side-Math.cos(h)*forward;
      return [x*Math.cos(m)-z*Math.sin(m),-x*Math.sin(m)-z*Math.cos(m)];
    }
    return [c.x-me.x+side,gap(c.s+forward-me.s,length)];
  };
  const stereo = (dx, ds) => .94 * dx / Math.hypot(2, dx, .36 * ds);
  const falloff = distance => unit((55 - distance) / 15) / (1 + (distance / 13) ** 1.6);

  function motorSound(v, c, speed, level, doppler) {
    const t=ctx.currentTime, old=v.gear, m=v.m, limits=m.gears,
      dt=Number.isFinite(v.time)?clamp(t-v.time,0,.15):1/60;
    v.time=t;
    const gas=!!(c.gas||c.boost)&&!c.brake;
    while(v.gear<limits.length-1 && speed>=limits[v.gear])v.gear++;
    while(v.gear>0 && speed<limits[v.gear-1]-10)v.gear--;
    if(c.reverse)v.gear=0;
    if(v.started && old!==v.gear){v.shifted=t;v.down=old>v.gear;}
    if(v.started&&v.gas&&!gas&&v.rpm>m.idle+1500&&v.key==='golf')v.lift=1;
    v.gas=gas;v.lift=Math.max(0,v.lift-dt*4.8);
    const age=t-v.shifted, shifting=age<.17;
    const targetLoad=c.stun>0?.05:shifting&&!v.down?.08:c.brake?.10:c.boost?1.12:gas?1:.20;
    const launch=1100*targetLoad*(1-soft(0,24,speed));
    const coupled=m.red*speed/(c.reverse?38:limits[v.gear]);
    const targetRPM=clamp(Math.max(m.idle+launch,coupled)+(c.drift?240:0)+
      (shifting&&v.down?420*(1-age/.17):0),m.idle,c.reverse?3900:m.red*1.025);
    const rpmBlend=1-Math.exp(-dt/(shifting&&!v.down?.055:.11));
    v.rpm=v.started?v.rpm+(targetRPM-v.rpm)*rpmBlend:targetRPM;
    v.load=v.started?v.load+(targetLoad-v.load)*(1-Math.exp(-dt/.07)):targetLoad;
    v.started=true;
    const rev=unit((v.rpm-m.idle)/(m.red-m.idle)), load=v.load;
    // Both layers carry the same 720-degree timing. Their distinct pressure
    // waves and acoustic formants supply the combustion orders/higher harmonics.
    const cycle=v.rpm*v.tuning*clamp(doppler,.83,1.18)/120;
    const jitter=1+.002*(1-rev)*Math.sin(33*t);
    smooth(v.body,cycle*jitter,.030);smooth(v.rasp,cycle*jitter,.034);
    smooth(v.intakePipe.frequency,590+rev*1300+load*250,.10);
    smooth(v.resonance.frequency,(v.key==='mustang'?95:v.key==='m3'?225:140)+rev*95,.09);
    smooth(v.induction.gain,.095+.30*load*(.38+.62*rev),.045);
    smooth(v.grit.level,.025+.21*load*rev,.05);
    smooth(v.grit.hz,260+cycle*m.pulses.length*4.3,.08);
    if(v.bed){
      // Low-level mechanical texture, not the dominant firing-frequency source.
      smooth(v.bed.playbackRate, (.47+rev*1.42)*clamp(doppler,.83,1.18),.08);
      smooth(v.bedGain.gain,.13+.14*load*(1-.45*rev),.06);
    }
    smooth(v.motor.gain,level*(.085+.071*rev+.13*load),.035);
    smooth(v.pipe.frequency,(430+2300*rev+1000*load)*m.pipe,.08);
  }

  // Acoustic profiles are illustrative tyre/ground signatures, not recordings
  // of particular streets. Shared continuous noise and smoothed bands avoid
  // restarting a loop when any wheel crosses a surface boundary.
  // [level, pitch, default roughness, loose particles, chatter, squeal]
  const surfaces = Object.freeze({
    asphalt: [1,1,.12,0,.16,1],
    paving: [1.42,.79,.66,.08,.90,.85],
    gravel: [1.20,1.23,.58,.90,.60,.45],
    dirt: [.86,.68,.55,.55,.46,.30],
    sand: [.62,.58,.68,.26,.28,.18],
    concrete: [1.16,1.14,.24,.02,.40,.96]
  });
  function surfaceMix(c, shoulder, speed) {
    const spec=surfaces[c.roadSurface]||surfaces.asphalt;
    const r=c.roadRoughness??c.roughness;
    const rough=Number.isFinite(r)?unit(r):spec[2];
    const grip=Number.isFinite(c.roadGrip)?clamp(c.roadGrip,.3,1.1):1;
    const run=unit(speed/65), fast=clamp(speed/250,0,1.2);
    return {
      base: (.18*spec[0]+.045*rough+.055*shoulder)*Math.sqrt(fast),
      pitch: spec[1]*(145+350*fast)+180*shoulder,
      texture: .12*spec[4]*run*(.4+.6*rough),
      texturePitch: spec[1]*(260+680*fast),
      particles: .25*run*Math.max(shoulder,spec[3]),
      squeal: spec[5]*(.7+.3*grip)
    };
  }

  function roadSound(v, c, speed, level, local, ds, dx, relative, radial, doppler, length) {
    const fast = clamp(speed/250,0,1.2), rolling = unit(speed / 65);
    const flutter = Math.sin(19 * ctx.currentTime + dx);
    const lateral=Math.atan2(Math.abs(c.vx||0),Math.max(2,c.v));
    const slip=Math.max(soft(.06,.34,lateral),c.drift?.85:0,c.brake?.28:0,unit(Math.abs(c.yawKick||0)*2.5));
    const shoulder=Number.isFinite(c.cityX)?unit(c.roadShoulder||0):
      unit((Math.abs(c.x)-(globalThis.Sim?.half??8.6)+1.74)/.58);
    smooth(v.road.gain, level);
    const material=surfaceMix(c,shoulder,speed);
    smooth(v.surface.level,material.base,.09);
    smooth(v.surface.hz,material.pitch*doppler,.09);
    smooth(v.texture.level,material.texture,.09);
    smooth(v.texture.hz,material.texturePitch*doppler,.09);
    smooth(v.tyre.level,.47*rolling*slip*material.squeal,.030);
    smooth(v.tyre.hz,((c.brake&&!c.drift?1420:960)+speed*1.25+97*flutter)*doppler);
    smooth(v.jet.level,c.boost?.23:(v.key==='golf'?.09*v.load*unit(v.rpm/6000)+.12*v.lift:0),.065);
    smooth(v.jet.hz, 1400 + speed * 5);
    if (local) {
      smooth(v.rush.level, .28 * fast ** 1.6, .13);
      smooth(v.rush.hz, 340 + 560 * fast);
      // Quiet open-air urban bed, independent of engine revs; not a fake
      // traffic recording. Shape falls off as road/wind dominate at speed.
      if(v.ambience)smooth(v.ambience.level,Number.isFinite(c.cityX)?.032*(1-.60*fast):0,.18);
      if(v.gravel)smooth(v.gravel.level,material.particles,.09);
      const side=Number.isFinite(c.cityX)?(c.impact?.side||0):Math.sign(c.x||0);
      if(v.edgePan.pan)smooth(v.edgePan.pan,.76*side);
    } else {
      // Continuous pass-by envelope follows separation even when snapshots skip the crossing.
      const near=unit(1-Math.hypot(dx,ds)/24);
      smooth(v.rush.level,.42*near*near*unit(relative/24),.035);
      smooth(v.rush.hz,1020+580*Math.tanh(radial/13));
      const side = stereo(dx, ds);
      for (const node of [v.enginePan, v.roadPan]) if (node.pan) smooth(node.pan, side, .028);
    }
    // The alternating kerb blocks follow the 640 road sections in world.js.
    const grinding = unit(c.grind || 0) * (.88 + .12 * Math.sin((c.s||0) * 3.3));
    smooth(v.edge.gain, level * rolling);
    smooth(v.bumps, Math.max(2, c.v * 640 / length));
    smooth(v.kerb.gain, Number.isFinite(c.cityX)?0:.12*shoulder, .02);
    smooth(v.scrape.level, .46 * grinding, .023);
    smooth(v.scrape.hz, 960 + 1200 * fast + 180 * flutter);
    smooth(v.metal.level, .36 * grinding, .023);
    smooth(v.metal.hz, 2030 + 780 * fast + 265 * Math.sin((c.s||0) * .87));
  }

  function play(source, destination, delay, duration, level) {
    const start = ctx.currentTime + delay;
    const amp = gain(destination);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(level, start + .004);
    amp.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(amp);
    if(shots.size>=48){const oldest=shots.values().next().value;oldest.stop(ctx.currentTime+.01);shots.delete(oldest);}
    shots.add(source);
    source.onended = () => {shots.delete(source);source.disconnect?.();amp.disconnect?.();};
    source.start(start);
    source.stop(start + duration);
  }

  function tone(out, hz, duration, level, delay = 0, end = hz, type = 'sine') {
    const note = ctx.createOscillator();
    note.type = type;
    const start = ctx.currentTime + delay;
    note.frequency.setValueAtTime(hz, start);
    note.frequency.exponentialRampToValueAtTime(end, start + duration);
    play(note, out, delay, duration, level);
  }

  function burst(out, hz, end, q, duration, level, delay = 0) {
    const band = filter('bandpass', hz, q, out);
    const start = ctx.currentTime + delay;
    band.frequency.setValueAtTime(hz, start);
    band.frequency.exponentialRampToValueAtTime(end, start + duration * .72);
    const source = bufferSource();
    source.playbackRate.value = .87 + .25 * Math.random();
    play(source, band, delay, duration, level);
  }

  function crash(hit, level, side) {
    const wall = hit.kind === 'wall', p = unit(hit.power);
    const out = gain(pan(mix.effects, side), level * (.065 + .935 * p**1.42));
    const pitch = .93 + Math.random() * .15;
    // Body impulse, buckling panel or coarse masonry, then the chassis ringing out.
    tone(out, (wall ? 120 : 157) * pitch, .23 + .27 * p, .64, 0, 38, 'triangle');
    burst(out, wall ? 1020 : 2250, wall ? 190 : 460, .72, .29 + p * .25, .98);
    burst(out, wall ? 3200 : 1360, 710, 1.4, .31, .68, .038);
    tone(out, (wall ? 276 : hit.end ? 445 : 596) * pitch, .29, .17, .017, wall ? 87 : 280);
    if (!wall) burst(out, 2710, 840, 2, .21, .58, .094);
    if (p < .7) return;
    // Suspension bottoms out and a panel folds again, even with every pane broken.
    tone(out, 107, .49, .37, .095, 33);
    burst(out, 1510, 330, 1.8, .51, .68, .12);
    tone(out, 732 * pitch, .39, .12, .156, 184, 'triangle');
  }

  function glassSound(car, me, length) {
    const { pane, fracture, zone = 1 } = car.impact;
    if (!(fracture >= 1 && fracture <= 3 && pane >= 0 && pane <= 3)) return;
    // The laminated windshield holds together, even at maximum damage.
    const cue = fracture === 3 && pane !== 0 ? 4 : fracture;
    const origin = zone % 3 - 1;
    let position = pane === 2 ? -.78 : pane === 3 ? .78 : origin * .4;
    let level = .14 + .065 * cue;
    if (car.id !== me.id) {
      const forward = pane === 0 ? 1 : pane === 1 ? -1 : -origin;
      const [dx,ds] = relativePosition(car,me,length,position,forward);
      const distanceGain = .63 * falloff(Math.hypot(dx, ds));
      if (distanceGain < .025) return;
      level *= distanceGain;
      position = stereo(dx, ds);
    }
    const slot = car.slot, source = ctx.createBufferSource();
    source.buffer = glass[cue];
    source.playbackRate.value = (pane === 0 ? .84 : pane === 1 ? .94 : 1) + Math.random() * .06;
    source.connect(gain(pan(mix.effects, position), level));
    glassVoices.get(slot)?.stop();
    glassVoices.set(slot, source);
    shots.add(source);
    source.onended = () => {
      if (glassVoices.get(slot) === source) glassVoices.delete(slot);
      shots.delete(source);
    };
    source.start();
  }

  function incident(car, me, time, length, audible) {
    const hit = car.impact;
    if (!hit || time < hit.at) return;
    // One body impact per incident, one fracture per participant, even across LAN snapshots.
    const seen = heard.get(hit.id) || 0, bit = 1 << car.slot;
    if (seen & bit) return;
    heard.set(hit.id, seen | bit);
    if (heard.size > 64) heard.delete(heard.keys().next().value);
    if (!audible || !effectsLevel || time - hit.at > .32) return;
    glassSound(car, me, length);
    if (seen) return;
    if (car.id === me.id) {
      if (time - lastLocal < (hit.power >= .7 ? .09 : .21)) return;
      lastLocal = time;
      duck=Math.max(duck,.43*unit(hit.power));
      crash(hit, 1, hit.side * (hit.end ? .34 : .7));
    } else {
      const [dx,ds] = Number.isFinite(me.cityX) ? relativePosition(car,me,length) : [hit.x-me.x,gap(hit.s-me.s,length)];
      const level = .63 * falloff(Math.hypot(ds, dx));
      if (level < .025 || time - lastRemote < .17) return;
      lastRemote = time;
      crash(hit, level, stereo(dx, ds));
    }
  }

  function drive(cars, me, time, length) {
    if (!me || !Number.isFinite(me.v) || !Number.isFinite(time) || !(length > 0)) return;
    const audible = ctx?.state === 'running' && active() && (engineLevel || effectsLevel);
    if (audible) {
      mixer();
      const elapsed=Number.isFinite(lastMixTime)?clamp(ctx.currentTime-lastMixTime,0,.15):1/60;
      lastMixTime=ctx.currentTime;duck=Math.max(0,duck-elapsed*2.0);
      const s = me.s - Math.floor(me.s / length) * length;
      smooth(mix.wet.gain, Number.isFinite(me.cityX)?.14:!globalThis.Sim?.map && s>=765&&s<940?1:0,.12);
    }
    incident(me, me, time, length, audible);
    for (const c of cars) {
      const local = c.id === me.id;
      if (!local) incident(c, me, time, length, audible);
      if (!audible || c.finish != null || !Number.isFinite(c.v)) continue;
      const [dx,ds] = relativePosition(c,me,length);
      const distance = Math.hypot(dx, ds);
      let v = voices.get(c.id);
      if (distance > (v ? 63 : 55)) continue;
      if(v && v.m!==profile(c)){retire(v);voices.delete(c.id);v=null;}
      if (!v) {
        v = vehicle(local, c.slot ?? 0,c);
        voices.set(c.id, v);
      }
      v.present = true;
      const urban=Number.isFinite(me.cityX)&&Number.isFinite(c.cityX);
      const h=me.heading||0;
      const dvx=(me.worldVX||0)-(c.worldVX||0),dvz=(me.worldVZ||0)-(c.worldVZ||0);
      const forward=urban?-dvx*Math.sin(h)-dvz*Math.cos(h):me.v-c.v;
      const lateral=urban?dvx*Math.cos(h)-dvz*Math.sin(h):(me.vx||0)-(c.vx||0);
      const radial=(forward*ds+lateral*dx)/Math.max(3.5,distance);
      const doppler=clamp(343/(343-radial),.85,1.17);
      const relative=Math.hypot(forward,lateral);
      const level = (local ? 1 : .54 * falloff(distance))*(1-duck);
      const speed = Math.max(0, Math.min(300, c.v * 3.6));
      motorSound(v, c, speed, level, doppler);
      roadSound(v,c,speed,level,local,ds,dx,relative,radial,doppler,length);
    }
    for (const [id, v] of voices) {
      if (!v.present) { retire(v); voices.delete(id); }
      v.present = false;
    }
  }

  function event(name) {
    if (ctx?.state !== 'running' || !active() || !effectsLevel) return;
    const out = mixer().ui;
    switch (name) {
      case 'click': tone(out, 690, .085, .17, 0, 470); break;
      case 'count': tone(out, 622, .31, .29, 0, 622, 'triangle'); break;
      case 'go':
        tone(out, 1244, .53, .25);
        tone(out, 622, .48, .2);
        break;
      case 'lap':
      case 'finish': {
        const finish = name === 'finish';
        const notes = finish ? [330, 494, 523, 659, 831, 988, 1319] : [659, 831, 988];
        notes.forEach((f, i) => tone(out, f, finish ? .72 : .36, .21, i * .09, f, 'triangle'));
        if (finish) tone(out, 329.6, 1.2, .24, .54);
        break;
      }
      case 'boost':
        burst(mix.effects, 670, 4400, 1.5, .75, .58);
        tone(mix.effects, 90, .46, .19, 0, 320);
        break;
    }
  }

  globalThis.Sound = { unlock, mute, setLevels, stop, resetRace, drive, event };
})();
