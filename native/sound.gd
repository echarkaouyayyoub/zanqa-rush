extends Node
## Offline PCM bank and model-specific cylinder pressure waves, synthesized once. Godot's mixer handles resampling, stereo
## position and reflections. Nothing here advances an oscillator on a game tick.

const RATE := 22050
# Model engine orders and approximate gearing, not vehicle dyno measurements.
const PROFILES := {
	"zr27":{"idle":920.0,"red":7000.0,"gears":[52.0,88.0,126.0,168.0,210.0,260.0],"pulses":[1.0,.95,1.03,.96],"phase":[0.0,.006,-.003,.004],"bassy":.15},
	"golf":{"idle":800.0,"red":6500.0,"gears":[49.0,91.0,132.0,179.0,225.0,260.0],"pulses":[1.0,.90,1.04,.95],"phase":[0.0,.006,-.005,.008],"bassy":.13},
	"m3":{"idle":850.0,"red":8000.0,"gears":[54.0,94.0,139.0,185.0,232.0,285.0],"pulses":[1.0,.93,1.04,.94,1.02,.97],"phase":[0.0,-.003,.004,0.0,-.004,.003],"bassy":.08},
	"mustang":{"idle":720.0,"red":7100.0,"gears":[63.0,105.0,151.0,199.0,247.0,290.0],"pulses":[1.13,.72,1.1,.84,1.18,.77,1.1,.82],"phase":[0.0,.011,-.009,.006,0.0,-.011,.006,-.006],"bassy":.25}
}
const GEARS: Array = PROFILES.zr27.gears
# CC0: domasx2's loop_0.wav, OpenGameArt, 2011 (public domain / CC0 re-release).
# https://opengameart.org/content/racing-car-engine-sound-loops
# Original SHA256 69d74b106509037ce547429e4c3f9ae906b0fffe88d0bb8b3b5a8b0cfc239048
# Same filtered, crossfaded 11025 Hz signed PCM8 as the Web client; not a model recording.
const ACOUSTIC_PCM := (
	"W1tbW1xbXFxcXFxcXFxcW1tbW1tbXFxcXFxdXV5eX2BgYWFiY2RkZGRkZGJiYmFhYWBfXl1cW1paWVdWVVRTUlFQTk1LSkhHRUNCQUA+PTw7OTk3NjUzMS8v" +
	"LiwsKyopKSkoJycmJSQjIiAfHhwbGhkYFxUTEhAPDg0NDAsKCQgGBQQCAf/9+/j39PLw7uzr6efl4+Lh393b2tjX1dTS0M/MysjFw8LAvry6uLa0s7Gwr62s" +
	"q6qpqamoqKenp6ampaSjo6KioqKioaKio6OjpKSlpqeoqaqsra6wsrO2uLu9v8HExsnLzdDS1dbY2dvc3uDi4+Xn6ers7e/x9Pb4+v3/AgQGCAsOEBIUFhcZ" +
	"Gx0eHyEjJCUmJigpKSoqKywsLS4uLi4uLzAwMDAwMTAwMC8vLzAwMDAxMjIzMzQ0NDU2Nzc4OTk6Ozw8PT9AQUJDRUZHR0hKS0tMTUxNTU5OT1BQUFBQT09O" +
	"TUxMSklJR0ZFQ0JAPjw6ODUzMC4sKiglIyAdGxcVExANCgcFAgD++/j18/Du6+jl4uDd2tfV0s7Lx8XCvru4tbKvraqopaOhoJ6dm5qZmJeXlpWUkpKRkI+O" +
	"jY2NjIyMjY2Njo6PkJGSk5SWl5manJ6go6aoq62wtLa5u7/BxMbIy83P0dPV2Nrc3+Lk5+rt8PP3+f3/AgUICg0PEhUXGBocHyEjJScpKi0vMDI0NDU2Nzc4" +
	"ODk5Ojo6Ozs7Ozw8PD09Pj4+Pz9BQUJCQ0NDRERERUVGRkdHSUlKS0xNTk9QUVJSU1RUVFRVVlZWWFhYWVlaW1tbW1paWllYV1VVVFNSUU9OTEpJRkVDQD07" +
	"ODUzMC0qJiMhHhsYFhMQDgoIBQMB/vv59vPx7+zp5+Ph3trX1NHOzMjFwr+8ube1tLGvrqyqqaempKOhoJ+enZybmpmYlpWUk5KRkZCPjo6PkJGSkpOUlpiZ" +
	"m5yen6Gjpaepq62usbK0t7m7vL/BxMbIyszO0dPV2Nrc3+Hk5+ns7/H1+Pv+AgUJDA8SFBYYGhwdHyAiIyUnKCorLS8xMjQ1NjY4ODk7Oz09PT4+Pz4+Pj4+" +
	"PT4+PT0+PT09PT4+Pz8/P0A/QEBBQkNDRERFRkZHSEhISUlLS0xMTU1OT09QUFBQUFBPT05NTEtKSUhHRURCQD8+PTw5NzUzMS4rKSYkIR4bGBYTEA4LCQYC" +
	"//37+PTy7+3q6OXi4N3a19TSz8zKx8XDwb+9vLq4trSysa+trKqoqKalpKOioJ+enZybmpmYmJaWlZSUlJSTk5OTlJWWl5iamp2foaKkpqmqrK+wsrS3uLq8" +
	"vsDCxcbIy87Q0tXX2tzf4ePl6Ovu8fT3+v0AAwYJCw4RExYYGh0eICIkJScoKistLjAxMjM0NTU2NjY3Nzg3ODc3Nzg3Nzg4ODc3NjY2NjY2NjY2NTU2NjY2" +
	"Nzg5Ojs8PT9BQ0RFR0hJS0xNTk9PUFFRUlNUVVVWVldYWFhZWVlYWFZWVlZVVFRSUVFQTk1LSkhGREJBQD08Ozg2MzAtKicjHxwYFBANCQUC/vv39PHu6+jl" +
	"4uDd2tfV0tDNycfDwL27uLWzsK6sqqinpaOioJ+dnJycm5uam5qamZiZmZmZmZmampucnZ6foKGho6Smp6mqra+xs7W4u72/wsXHyszP0tXX2dvd3+Lk5ufp" +
	"6+3v8fP09vj5+/4AAgMFBwkLDQ8RExQWGBscHiAhIyQmJykqKywuLi8vMDAxMTIyMjMzNDQ1NTU1NTU0NDQ0NDQ1NTU1NTY2Nzc3ODg5Ojo6Ozw8PT0+Pj9A" +
	"QUFCQ0NERUVGRkZHR0dHR0dHRkZGRURDQUA/Pj48Ozo4NzU0MzEvLSspJyUiIB0bGRUTEQ8MCQYEAv/9+/n39PLw7uzq6OXj4d7c2djV09DOy8nHxcPAvru5" +
	"trOxrqyqp6WjoaCenZybmpqYl5aVlZSTkpKRkZGRkZGQkJCRkZGTlJWXmJqcnZ+goqSlp6mrrbCytbi7vsDDxsjLztHT1tjb3eDi5Ofp7O7x9Pb5/P8DBQgM" +
	"DhIVFxocHyEjJicqLC4wMjM1Nzg5Ojs8PD09Pj4+Pj4/Pj4+Pj4+Pj4+Pj49Pj09PT09PT09PT0+Pj4/P0BAQUJCRERFRkdHSEpKS0xNTU5PUFBRUlNTU1RV" +
	"VVVVVVVVVVRUUlJRUE9OTUxKSUhGRUNCQD48Ozg2NDEvLCkmIyEdGhcTEAwIBQL//Pr29PHu6+jm49/d2tfU0c7MycfEwb67ubazsa+tq6mopqSjoZ+fnZyb" +
	"mpqZmZmZmZqampqbm5ubm5ucnZ6goaKkpqepq6yusLK0tri6vL7AwsTGx8nMzc/R09TX2dvc3uDi5Obo6ezu8fP1+Pr9/wIEBwkLDhASFRcZGxweHyEjJCYm" +
	"KCkqKywtLjAxMjIzNDU2Nzk6Ojs8PD0+Pj4+Pj4+Pj4+Pj4+Pj4/Pz9AQEBAQEBAQEFBQUJCQkNEREVGR0hJSUpLS0xMTU5OTk5OT05OTk1NTEtJSEZFQ0E+" +
	"PTs5NzY0MjAuKykmIyAdGxgVExANCgcEAv/8+fbz8O3q5+Ti397b2dfV09HPzcvKyMbFwsG/vbu6uLe1tLKwrqysqqinpqWkpKSjoqGhoaCgn5+fn56enp6e" +
	"np+fn6ChoqOkpaaoqausrq+wsrS2t7m7vsDBw8XHycvNz9HS1NbY2tze4ePl5+rs7vHz9ff6/P4BAwUHCQwNDxERExUWGBobHSAiIyQmKCkqKywtLS4uLi8v" +
	"MDAwMDAwMDAxMDAwMDExMC8vLy8vLy8uLi4vLy8wMDEyMzQ0NTY4OTo8PT9AQUJERERERUVGRkdHSEhJSUlJSUlJSUlISEdHR0dGRkVERENBQD8+PDs6OTc2" +
	"NDIwLispJyUiHxwZFhMQDAoHBAH++vf18vDt6+nm5OLf3drX1dLPzMrHxMG/vLq4tbOwr66tq6qpqKempaWkpKOkpKOjo6Oio6OjpKSkpKWmp6ipqqyur7Cx" +
	"s7S1t7i6vL7Aw8XHyszP0dPV2Nrd3+Hj5ufq7O/w8vT2+Pn7/gABAwYICgwODxETFRYYGhscHR4gISMjJCUnKCorLC0uMDAxMTIyMjIzMzMzMzQ0NTU1NDU1" +
	"NDQ0NDQ0NTY2Njc4ODk5Ojw9Pj9AQUFDREVGR0dISUpLTE1NTk5PT09PT09PTk5NTU1MS0tKSEdGRUJBPz48Ojg2MzEvLCkmIyAcGRYSDwwKBwQB/vv49vLw" +
	"7evo5ePh393a2NbV0tHPzcvJx8XCwL68uri1s7KwrqyrqainpaSkoqKhoKCfnp6enZ2dnJycnJybnJycm5ycnJ2en6Cho6Smp6iqrK6wsrS1t7m7vr/Bw8XG" +
	"yczNz9HU1tnb3eDh5Obo6uzu8PL09/n7/QADBQgKDQ8RExYYGhweHyEjJCYnKCosLS8xMjM0NDU2Njc3Nzc4ODg4ODg5ODg4ODg4ODg4ODg5OTk5Ojo5Ojs7" +
	"Ozw9PT4+P0BBQUFCQ0RFRUZGR0dHSEhJSUpKSktMTExNTU5OTk5OTU1MS0tJSUhGRURDQT89Ozk3NTMxLy0rKSclIiAdGxgVExANCgcFAv/9+vf18u/t6ujl" +
	"4t/c2dbT0MzJxsPAvLm2tLKwrqyqqKimpaOhoJ+enp2dnJ2dnZycnJubm5ubmpubm5ydnp+goqSlpqiqrK2vsrO1t7m7vb/Bw8bIys3P0dTV2Nrd3uDi5Obo" +
	"6uzu8PL09/j6/P4BAwYICw0PEhQXGRobHB0fICIjJCUmJygpKiorLC0uLy8wMTIzNDU1NjY2Njc4ODg4OTk6Ojs8PD09Pj5AQEFBQkNERUZGRkdHSElKSktM" +
	"TU5QUFFRUlJTU1RUVFVWVlZWVlVVVFNRUE9NTEpIR0ZEQkE/PTs5NzUyMC0qJyQhHhoXFBEOCwgFAv/8+ff08O7r6ebk4d/d29nX1NPRzs3LycfFxMPBv769" +
	"u7q4t7WzsrCvrayrqqmop6alpaSioqGhoaCfn56enp6dnZ2dnZ2en6ChoqOlpqeoqaqrra6vsLGztbe4ury9v8HCxcfIys3P0NLU1tfZ293f4eLl5+rt8PL1" +
	"+Pv9/wEEBggJDA0QEhQWGBscHyEjJScoKSstLS8vMDEyMjMzNDQ1NTY3Nzg4ODg4OTk6Ojo7Ozw8PDw8PT09Pj4/QEBCQ0RFRkhJSUtLTE1OTk5PT1BQUFBQ" +
	"UVFRUFFQUFBPT05NTEtLSUhIRkVCQT89PDo4NjQyMC0rKSclIiAeGxgVEg8MCQYC/vz49fLu7Onm49/d2tjV09DOy8nHxMK/vbu4tbOwr6yrqaempaSjoqGg" +
	"n5+fn5+foJ+fn5+foKCgoKChoaKio6Slpaeoqaqrra6vsbKztri6vL2/wcTGyMvNz9HT1tjb3N/h5Obo6uzu7/L09vn7/QACBQgKDRARFBYZGx0eISMlJygq" +
	"Ky0uMDEyMzQ2Nzc4OTo7Ozw8PT0+Pj9AQEFBQkJCQkFAQEA/Pz8/P0BAQEBAQUFBQUFDQ0RERUVGR0hJSktMTU5PUVJTVFVWVlVVVFVUVFNTU1NSUVBOTUxL" +
	"SUhGRUNBQD47OTY0MS4rKCUiHhsYFRIPCwgEAP359vPw7Orn5OHf3NrX1NLPzMrHxcPBvry6uba0sbCtrKqpp6alo6KhoZ+enZycnJycnJ2dnZ6enZ6enp2e" +
	"np6en5+goKGioqOkpaWmp6iqq6yusLGztba4ury+wMPFyMrMz9HS1NbY2tvd3+Hi5Obo6evs7vDy9Pf4+/3/AgQGCAoMDQ8RExUXGRsdICIkJygqLC4vMDIz" +
	"MzQ1NjY3ODk5Ojs7PD09Pj4/QEFCQkJCQ0NDQ0NDQ0JDQ0RERUVGR0hISUpLTE1PT09QUFFRUlJSUlJSUlNTU1JTU1NSUlFRUFBOTU1MS0lIRkVDQT89PDo4" +
	"NjQyMS4sKigmIyEeHBoXFBIQDQoIBgQB/vv49vTx7+zp5uTh39vZ1tPQzcrHxcLAvbu4trSysK6trKqpqKempaWkpKOioaCfn56enJuampmZmJeXmJiYmZqb" +
	"nZ+goaOlp6iqq62vsbS1t7m7vsDDxcfKzM7R09bY297g4uXn6+3w8vX4+v0AAgQHCg0PEhQWGBodHiAhIyUmJygpKiwtLi8vLzAxMzQ1NjY3Nzg5Ojo7Ojo5" +
	"OTk6Ojo6Ojo7Ozw7PDw8PT0+Pj4/QEFBQkNDREVFR0hJSkpLS0tMTExLS0pLSktKSkpKSkpJSEdHRkVEQ0JBQD48Ojg2NDIvLSsoJiQhHxwZFhMPDAgFAv/9" +
	"+vf08u/t6+fl4uDd3NrZ1tTS0c/MysfFw8C+u7q4trSzsbCurauqqKempaWlpKOjo6KhoZ+gn56dnZycnZ2dnJycnJycnJycnJydnZ6foaOkpqiqrK2vsbO0" +
	"trm6u72+wMLExcfJy8zO0NLV19nb3uDi5Ofo6+zv8vX3+fz/AgQHCgwPEhUXGRsdHiAiIyQnKCosLi8xMjQ2ODk6Oz0+Pj9AQUJDRERFRUZHR0hJSktLTE1O" +
	"Tk5OT09PT09PUFFRUlNVVldYWltcXl9gYWJjY2VlZWVlZGNjY2JgX19eXVxbWllXVlRSUE5MSkhGRUNAPjw5NjQxLywpJyQhHxwZFhMQDQkGAwD8+PTw7enl" +
	"4t/b19XRz83KyMXDwb++vLq4tbOxr62rqaako6GfnZybm5qZmZiYmJiYmJiYmJmYmJmZmpqam5ycnZ6goKGio6WmqKmqrK2vsLGytLa4ubu9v8HExsnMztHT" +
	"1tjb3d/h5Obo6u3w8vX2+fv+AAIEBwkMDxEUFhkbHR8hIyUnKSosLS8xMzU2Njg6Ozw9PT4+Pz8/QEFBQkJEREVGR0dISEhHR0dGRkZGRkZGRUVFRUZGRkdH" +
	"SElJSkxMTk5PUFFRUlNUVFVVVVZXV1dWVVVVVVRTUlFQT01MS0lIRkRCQD48Ojc1Mi8tKygmIh8cGRYTEA0KBwQB/vr39fPw7evp5uTh39za19TSz8zKyMXD" +
	"wL+9u7i2tLGvrqyrqqinpqWkoqGfnp2bmpqZmZmZmJmYmJeYl5eXl5aXmJiYmJmZmpqbnJ2en6CjpKanqausrq+wsrO0trm7vb/CxMbIyszO0dPV2Nvc3+Dj" +
	"5efp6+7x8/X5+/4BBAcLDRASFBcaHB4gIiQnKCstLjAxMzQ2ODk6Ozw9Pj8/QEFCQ0NEREVGR0dISUpKSkpKSUpJSUlKSkpKSktMTE1NTlBQUVJTVVVVV1dX" +
	"WFhYWFhXV1dXVlVVVFRTVFNTUlFRUFBOTk1MSklHRkRCQD48Ojc1MjAtKiglIyAdGhcUEg8MCQUC//369/Ty7+zp5+Ti4N7c2djW1NLQzcvJx8XCwL68urm3" +
	"tbKwr62sq6qop6alpKOioaGhoJ+enp6dnZ2cm5uampqampqbm5ucnZ6hoqOkpaanqKqrrK2vsLGys7W3ubu9v8HExsnMztHT1tja3d/g4+Xn6uzv8fT2+fz/" +
	"AgQGCAoMDg8RExUXGBkbHR8iIyUmJykrLC4vMDEyMzQ0Njc5Ojs8PD0+PkBAQEBAQUFCQ0RFRUZHSEhISUpLS0xNTU5QUVJTU1RUVFVVVVVWVVZWVldXV1hX" +
	"V1dWVlVVU1JRT05NS0lHRkNBPz06OTY0MC4rKSUiIBwZFRIOCwkFAwD9+vf18vDt6+jm4+De3NrX1tTRzszLyMbEwsC+vLu5t7a0s7Gwr62trKuqqamop6em" +
	"paWlpKSko6KhoKCfn5+enZ2dnZ2dnp6foKGho6SmqKmrrK6wsrO1tri5u72+v8HDxcfJy8zP0dPW2Nrd3+Hj5efq7fDy9fj6/f8CBQgLDQ8SFBYYGhweHyAi" +
	"IyYnKSstLjAyNDY3OTo7PD0+QEBAQUJDQ0NDRENERERERERERERERERFRUZGRkdISElKS0xNTlBRUlRVV1laXF1dXl9eX19fX19fX15dXl5eXV1cW1paWVhW" +
	"VFNSUE1LSUdFQ0E+Ozk3NTIvLSspJiQhHxwZFhQRDgoHBAH++vf08O3p5+Pf3NnW1NHPzMrHxcLBv727ube1s7KwrqyrqqmnpqSjo6KhoaCfn5+fn56enp2d" +
	"nZydnZycnJydnZ6en5+foaGipKWmp6iqq62usLKztbe4ury+wMPFyMrNz9LU1tja3N/h4+bn6evt7/H09fj5+/4AAwUHCQsNDxETFRgZGx0fIiQmKCssLjAx" +
	"MzQ2Nzk6Ojs8PD4/QEFBQkJCRERERUVFRkZGRkZGR0dISElJSUpLTExMTU5OUFBQUVFSUlNTU1NTU1NTU1JSUlJRUVBPT05NTUxKSUhGREJBPz06ODYzMS8t" +
	"KigmJCEfHBkXFRIPCwgGAgD9+vf08e/t6ujm4+Hf3dvZ19XS0M3LycjFw8G/vLu4t7W0s7KwrqyrqaelpKKgn52cmpmYl5eWlZSTkpGRkZCQkJCQkJCQkJGS" +
	"k5OTlJaXmJmam52en6GipKWnqaqsrrCytbe5vL7Aw8XIys3Q0tXY293g4+bo6+7x9Pb5/f8CBgkMDxIVGBseICMlKCstLzI1Nzk7PD4/QUJERUZGR0hJSkpL" +
	"S0tMTE1NTU9PUFFRUlJTU1NTU1NTU1NTU1NTVFRUVVVWV1hZWVpaWlxcXFxcXV1cXF1dXV5fX19fXl5dXFpZWFdVU1FPTUtIR0RBQD47OTc1MzIvLSspJyQh" +
	"HhwYFhMQDQoHBAH9+vfz8Ozp5eLf3NrX1NHPzczKyMbDwsC+vLu6t7WzsbCtq6mopqWkoqGgn56dnJybm5qZmZiYmJiXmJiYmJiYmZqanJydnqCho6Wmp6mq" +
	"q62vsLK0t7i5u72/wcLFxsjLztDS1dfa3d/i4+bo6uzv8PP19/r9/wIFCAoNDxETFRgaHR4gIiQmKCorLS8xMzQ1Njk7Oz0+Pj9BQUJCQ0NFRUVFRUZHR0dI" +
	"SEhISUlKS0tMTU1OTlBQUlNTU1RVV1dYWVlZWlpbWlpbW1paWllZWllZWVlYV1dWVVNTUVBOTEpIRkRBPzw6NzQyMCwqJyQgHRkWEg8LBwMA/fn28/Hu6+fl" +
	"4uDd2tjW09HPzMrIxsTBv727ube0srCtq6qopqWjoqGgnp6dnJybmpqZmZmZmJiYl5eXlpaWlpeXlpaWlpaWlpaXl5iYmZqcnaChoqSmqKqsrrCytLa4ury9" +
	"wMLDxsjKzM7Q0tXX2dze3+Lk5+rs7vHz9vn8/wIFCAsOERMWGRseHyEjJSYoKiwvMTM1Nzk6PD4/QEJDQ0RERUVGR0dHR0hHR0hHR0hISEhHSEhHR0dHR0dG" +
	"RkZHSEhJSkpLTE5QUVJTVFVVVldXV1dYWFhYWFhYVlZVVVRTU1JRUFBOTkxLSUhHRkRCQD89Ozk3NTMxLiwqKCYkIR8dGxgWExEPDAkGAwH9+vj18u/t6ufk" +
	"4t/d2tfV09HOy8nHxcLAvbu5t7Wzsa6tq6qnpaSioaGfn56dnZ2dnJybm5ubm5uampmZmJiYmZmam5udnp+goqOlpqiqq62vsrS1t7m6vL/BxMfKzM7R1NbZ" +
	"2t7g4uTn6ert7/L09vj6/f8CBAcKDA4QExYYGhseHyEkJigpKy0vMTM0NTc4Ojw9Pj4/QEJERUZHSUpLTE1OT09QUFFRUVBQUVBRUVFRUlJSUlNUVFVVVVZX" +
	"V1dXWFhYWFhZWVlZWFhYV1dXV1ZVVVRTUlBPTUxKSUdFQkA+Ozk3NDEvKyglIyAdGhgVEg4LCAUC/vv39PHv7Onm4+Hf3drY1tXT0dDOzMrJx8XDwb+9u7m4" +
	"trWzsrCvrayrqqimpaOhn56cmpmYl5WUk5OTkpGQkI+Pjo6Ojo2NjY6Ojo+PkJGSk5WWmJqbnJ6foqSlp6mrrK6ws7a4u77Bw8bJzM/S1Nja3N7h5Obp7O/x" +
	"8/b6/QAEBgkMDxIVGBsdICIlJykrLS8xMzY4OTw+QEFCREVGR0hISUlKSktLTExMTU1NTU5OTk5OTk5OTk5NTU1NTExMTExMTU1OT09QUVJTVFVWV1hZWltb" +
	"W1xcXFxdXV1dXVxdXFtaWllYVlVUU1BOTUtJRkRBPz06ODUzMS4sKigmIyEfHBkWExANCQUC//v49PHt6ebj4d3Z1tPRzszJx8TBwL68uri2tLGvrauqqKak" +
	"oaCdnJuZl5aVlJOSkpKSkZGRkpKSkpOTk5SUlJWWlpeYmZqcnp+ho6aprK2vsbO1t7i7vsDBw8XHycvN0NLV19rc3+Hk5unr7e/x8/X3+fz+AAIEBwkMDhAS" +
	"FRcZGx0fISMlJygqKy0uLzAyMzQ1Njc4OTs7PDw9Pj4/QEFCQ0RGRkdISUlJSUlJSktLTExNTU1OTk9PT09QUFJSUlNUVVZXWFhZWltcXF1dXV1dXV1dXVxc" +
	"W1paWVhXVlRSUE5MSUdEQj88Ojc2MjAtKyclIh8bGRUSDwsIBQH++vf08e7q6OXi4N3b2NbU0tDNy8nHxcPBv769u7q4t7W0s7KxsK+urayrqainp6Wko6Kh" +
	"oJ+fnp6enZybm5qZmpmZmZiZmZqampubnJydnZ6foaOlpqepqqytr7Cys7S2t7q8vsDCxMbHyczO0NLU1tjb3eDi5efq7O/x9Pf6/P8CBAcJDA4QExUXGRsd" +
	"HyIkJigqLC8wMzU3ODk7PT0+P0BBQUFBQkJDQ0NEREVFRUVFRUVFRERERERERENDREREREVGRUZHSElKTE1PUFFSU1NUVFVWVlVVVVVVVFRUU1NSUlJRT05O" +
	"TUtKSEdGREJAPjw7OTc1MzEvLiwpJyUjIR4cGRcVEhANCgcEAP369vPw7Onn4+Dd29jW1NHPzcvJx8XDwb+9ure0sq+sqqekoqCenJqYl5aVlJORkZCQkI+P" +
	"jo6Ojo6Oj46Pj5CRk5SVlpeYmpudn6Cho6WnqKqsr7K0trm7vcDEx8rN0dTW2dve4eTn6ezv8fT2+fv9AAIEBwkLDxEUFxodHyIkJikrLC4wMjQ1Nzg6Ozw9" +
	"Pj8/QEJDQ0RFRkZHR0hJSkpKS0tMTE1OTk5PT09PUFBRUVFSU1RUVFVXV1dXV1hZWltcXV1fYGFiYmNjY2RjZGNjY2NiYWBgXlxbWlhWVFFPTktIRkJAPTk3" +
	"MzAtKSYjIB0bFxMPCwgEAP359vLu6+jl4d/b2NXSz83KyMbDwb+9uri2tbOxr62sqqinpaSjoqCfnp2cm5qamZiYl5aWlpaWlpaVlpaWlpaWlpeXl5eXl5eY" +
	"l5mZmpqbnJ6foKKjpaeoq62vsbO1uLm7vb/AwsTGyMnKzM7Q0dTW19nb3N/g4+Tn6ezv8fT2+fv+AQMGCQwOERMVGBsdHiEjJScqLC8wMjU2ODo8PT9AQUNE" +
	"REZGSElKS0tMTE1NTk9PT09PT1BQUFBQUE9QUFFQUFFTVFVVV1laXFxeX2BgYWJiYmJiYmJgYF9gX15dXVxaWVhXVlRUUlFPTkxLSkhHRUNBPz48Ojc0MjAt" +
	"KykmJSMgHBoXFBEOCwgFAf78+fb08e/s6efl4t/e29nW09HPzMnGw8C8ubazsK2rqKWioJ6dnJqZmJeWlZSTkpKRkZGQj4+Pjo6OjY2Ojo6Oj5CQkZKUlZeZ" +
	"mpyeoKKkpqiqra+xs7S3ubu+wcPGyczP0tXY2t3g4+bn6u3v8vT4+v0AAwYJDA8RFBYZGx0fICIkJigpKy0uLzEyNDU2ODk7PD0+P0FBQkJDQ0NEREVFRkZH" +
	"R0dHSEhHR0dISEhJSUpKSktMTE1OUFFSU1NUVVZWV1dXVlZWVlZWVlVVVVRUVFNTUlFRUE9OTk1MSkhFQ0JAPjw6NzU0MS8tKickIR4aFxMPCwgEAf349fHu" +
	"6ufl4t/d2tjW1NLQz83LycfFw8G/vbu5t7WzsK+trKqpqKempqSko6OioaGgn5+enZ2cnJycm5uamZmZmJiYmJiXl5iXmJmZmpqam5ucnZ+hoqSlpqepq6yt" +
	"rrCxsrS1t7m7vb7AwsPFx8nLztDS09bY297g4uXo6+7y9fj8/wIGCQwPEhUXGh0gIiQmKSwvMTQ3OTw+QEJERUhJSkxOT1BQUVFSU1NTVFRUVVVVVlZWVldW" +
	"VlZWVlZXV1dXWFhYWVlaW1tcXV5fYGFiY2NjZGRkZGNjY2JhYGBfXVxbWllYV1ZVVFJQT01MSUhGQ0E/PTo4NTQyMC4rKSYkIh8dGhgVExEODAkGA//8+fXy" +
	"7uvo5uPg3tvY19TT0c/MysjHxcPBwL68ubi2s7Gvraupp6ako6OioqGgn56enZycnJycnJycnJycnJycnJ2enp+goqOlpaeoqqqsra+xsrO2uLq8vsDCxMfK" +
	"zM/R09bZ293g4uTm6Ovu8PL19/n7/f8CBQcJCw4QEhUXGRsdHyAiJCYoKSssLi8yNDQ1Njc4OTk7PD0+P0BBQkRFRkdHSEhJSUpLTExMTE1OTU5OT09PT1BQ" +
	"UlJUVVZVVldYWFlaWlpbW1xcXFxcXFtbWllYV1VUU1FQTUtJR0VCQD47Ojc1MzEuLCkmIyEeGxgVEhAMCAUB/fr28u/r6OXh39zZ19TSz83KyMbEwsC+vLq4" +
	"trSysK+tq6mopqWkoqGgnp2cmpmYlpWUk5OSkpGQkJCRkZGRkZGRkpOTk5SUlJSVlZWWl5eYmZqbnJ2foaKkpaeoqqyusLK0tri5u73AwsXHycvN0NHU19ja" +
	"3d/h5Obo6+7x8/f6/P4BBAYKDA8SFRgbHiEkJyksLjAzNTg5Oz5AQkNFRkdJSktMTE5OT1BRUlNTU1NTU1RUVFRTU1NTVFRUVFRTU1RUVFNUVFRUVFVVVlZW" +
	"VldYWFlZWVlaWlpaWVhXV1ZVVVVUUlJSUVBQT05NS0lIRkVDQT8+PDo3NDIvLiwqKCUkISAeHBsZFxUSEA0LCAUDAP779/Xx7uvp5uPg3drY1dPRz83LycfG" +
	"w8K/vby6uLe1s7Kwrq2rqqinpqSjoqKhoJ+fnp6cnJybmpqampmZmZmZmpubnJ2dnp+goqSlp6iqq6yusLK0tri5ury+wMLExsjKy83Q09XY2t3g4uTn6evt" +
	"8PL09vj7/QACBQcKDA4QEhUXGRseICIkJykrLS8wMjM1Njg5Ozw9P0BBQkNERkdISUpKS0xMTU5OTk9PT09QUFBRUVFRUVFRUlJTU1JSUlFSUlNSUlFRUVBQ" +
	"UFBQUFFQUE9PTk5OTUtKSUhHRURCQT48OTc0MS8tKigmIyIfHRoYFhQRDwwJBgQB//z69vTx7+3r6efm4+Hf3dva2NfU0tDOzMrIxsXDwsG/vr27uri3trW0" +
	"s7KxsK6trKupqainp6alpaWkpaSjoqGhoKCgoKCgn5+foKGioqKjpKSlp6iqq62vr7Gztba4ury9v8HDxcfKy87P0dTW2dve4OLl5+ns7vHz9/n8AAMGCQwQ" +
	"ExYZHB4hJCYpKy0wMjQ2OTs9P0JERkhKTE5QUlRVV1hZWlpaWw=="
)
const SHIFT_TIME := 0.17
const RIVALS := 3
const GLASS := ["", "crack", "web", "laminate", "shower"]
const NOTES := [329.63, 493.88, 523.25, 659.26, 830.61, 987.77, 1318.51]
const CUES := {"click": 0.14, "count": 0.27, "go": 0.29, "boost": 0.36, "finish": 0.31}
const LOOP_FADE := 192 # overlap in samples, not a fade to silence
# Illustrative shared tyre/ground signatures, not location-specific recordings.
# [level, pitch, default roughness, loose particles, chatter, squeal]
const SURFACES := {
	"asphalt": [1.0,1.0,.12,0.0,.16,1.0],
	"paving": [1.42,.79,.66,.08,.90,.85],
	"gravel": [1.20,1.23,.58,.90,.60,.45],
	"dirt": [.86,.68,.55,.55,.46,.30],
	"sand": [.62,.58,.68,.26,.28,.18],
	"concrete": [1.16,1.14,.24,.02,.40,.96],
}

var _voices := {}
var _bank := {}
var _buses: Array[StringName] = []
var _pan := {}
var _tunnel := AudioEffectReverb.new()
var _engine_bus: StringName
var _effects_bus: StringName
var _engine_level := 1.0
var _effects_level := 1.0
var _muted := false
var _paused := false
var _unfocused := false
var _motors := {}
var _duck := 0.0
var _blend := 0.0
var _last_time := -INF
var _seen := {}
var _next_hit := [-INF, -INF]


# Each instance owns its submix. Master and any recording effects are untouched.
func _bus(label: String, send: StringName, spatial := false) -> StringName:
	var key := StringName("ZR%s/%s" % [get_instance_id(), label])
	var index := AudioServer.bus_count
	AudioServer.add_bus()
	AudioServer.set_bus_name(index, key)
	AudioServer.set_bus_send(index, send)
	_buses.append(key)
	if spatial:
		_pan[label] = AudioEffectPanner.new()
		AudioServer.add_bus_effect(index, _pan[label])
	return key


func _player(key: String, bus: StringName, source := "") -> void:
	var player := AudioStreamPlayer.new()
	player.stream = _bank[source if source != "" else key]
	player.volume_db = -80.0
	player.bus = bus
	add_child(player)
	_voices[key] = player


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	var output := _bus("race", &"Master")
	_tunnel.predelay_msec = 34.0
	_tunnel.room_size = 0.68
	_tunnel.damping = 0.46
	_tunnel.hipass = 0.22
	_tunnel.dry = 1.0
	_tunnel.wet = 0.0
	var limiter := AudioEffectHardLimiter.new()
	limiter.ceiling_db = -1.5
	limiter.release = 0.12
	AudioServer.add_bus_effect(AudioServer.get_bus_index(output), _tunnel)
	AudioServer.add_bus_effect(AudioServer.get_bus_index(output), limiter)
	_engine_bus = _bus("motors", output)
	_effects_bus = _bus("effects", output)
	set_levels(_engine_level, _effects_level)

	for key: String in ["wind", "road", "tread", "tyre", "kerb", "scrape", "turbo", "ambience", "gravel"]:
		_bank[key] = _synthesize(key, 1.0, true)
	for model: String in PROFILES:
		_bank[model + "_engine"] = _pressure_wave(PROFILES[model], false)
		_bank[model + "_intake"] = _pressure_wave(PROFILES[model], true)
	_bank.engine = _bank.zr27_engine
	_bank.intake = _bank.zr27_intake
	_bank.acoustic = _acoustic_loop()
	var durations := {"click": 0.08, "count": 0.30, "go": 0.50, "boost": 0.74, "finish": 1.28, "shift": 0.18}
	for key: String in durations:
		_bank[key] = _synthesize(key, durations[key])
	for wall in [false, true]:
		for severe in [false, true]:
			_bank[_crash_key(wall, severe)] = _crash(wall, severe)
	_bank.crack = _glass(1, 0.12)
	_bank.web = _glass(5, 0.21)
	_bank.laminate = _glass(13, 0.35)
	_bank.shower = _glass(42, 0.79, true)

	for key: String in ["engine", "intake", "shift", "acoustic"]:
		_player(key, _engine_bus)
	for key: String in ["wind", "road", "tread", "tyre", "turbo", "ambience"] + CUES.keys():
		_player(key, _effects_bus)
	var side := _bus("edge", _effects_bus, true)
	_player("kerb", side)
	_player("scrape", side)
	_player("gravel", side)
	for key: String in ["hit", "near_hit"]:
		_player(key, _bus(key, _effects_bus, true), "car")
	for slot in RIVALS + 1:
		var key := "glass%d" % slot
		_player(key, _bus(key, _effects_bus, true), "crack")
	for i in RIVALS:
		var key := "rival%d" % i
		var motor := _bus(key, _engine_bus, true)
		_player(key, motor, "engine")
		_player(key + "_intake", motor, "intake")
		var wheels := _bus(key + "_fx", _effects_bus, true)
		_player(key + "_road", wheels, "road")
		_player(key + "_tyre", wheels, "tyre")
		_player(key + "_scrape", wheels, "scrape")
		_player(key + "_rush", wheels, "wind")


func _exit_tree() -> void:
	_buses.reverse()
	for bus in _buses:
		var index := AudioServer.get_bus_index(bus)
		if index > 0:
			AudioServer.remove_bus(index)
	_buses.clear()


func _wav(samples: PackedFloat32Array, loop := false, wide := false) -> AudioStreamWAV:
	var frames := samples.size()
	if loop:
		frames -= LOOP_FADE
		for i in LOOP_FADE:
			samples[i] = lerpf(samples[frames + i], samples[i], smoothstep(0.0, LOOP_FADE, i))
	var peak := 0.0001
	for sample: float in samples:
		peak = maxf(peak, absf(sample))
	var gain := 30500.0 / peak
	var pcm := PackedByteArray()
	var stride := 4 if wide else 2
	pcm.resize(frames * stride)
	for i in frames:
		pcm.encode_s16(i * stride, int(gain * samples[i]))
		if wide:
			# Decorrelate the two sides of broadband wind and rolling noise.
			pcm.encode_s16(i * stride + 2, int(gain * samples[(i + 7919) % frames]))
	var wav := AudioStreamWAV.new()
	wav.mix_rate = RATE
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.stereo = wide
	wav.data = pcm
	if loop:
		wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
		wav.loop_end = frames
	return wav


# 720-degree profile sampled at 3000 RPM = 25 cycles/sec. Both streams
# are precomputed, never regenerated on a frame. An exact cycle boundary
# keeps the loop continuous at any mixer pitch.
func _pressure_wave(spec: Dictionary, intake: bool) -> AudioStreamWAV:
	var table := PackedFloat32Array()
	table.resize(512)
	var n: int = spec.pulses.size()
	for j in table.size():
		var phase := float(j) / table.size()
		var pressure: float = spec.bassy * sin(TAU * 2.0 * phase)
		for i in n:
			var age: float = phase - float(i) / n - spec.phase[i]
			var d := fposmod(age, 1.0) * n / 4.0
			var attack := 1.0 - exp(-d * 430.0)
			var pulse := attack * (exp(-d*160.0) - .54*exp(-d*42.0)) if intake else attack * (exp(-d*60.0) - .38*exp(-d*13.0))
			pressure += spec.pulses[i] * pulse
		if intake:
			pressure += .08*sin(TAU*n*2*phase) + .045*sin(TAU*n*3*phase)
		table[j] = pressure
	var samples := PackedFloat32Array()
	# Exact periodic samples at 25 cycles/sec; 5 cycles = 4410 samples.
	samples.resize(4410)
	var mean := 0.0
	for sample in table:
		mean += sample / table.size()
	for i in samples.size():
		var pos := float(i)*5.0/samples.size()*table.size()
		var j := int(pos)
		samples[i] = lerpf(table[j % 512],table[(j+1) % 512],fmod(pos,1.0)) - mean
	var wav := _wav(samples)
	wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
	wav.loop_end = samples.size()
	return wav


func _acoustic_loop() -> AudioStreamWAV:
	var src := Marshalls.base64_to_raw(ACOUSTIC_PCM)
	var data := PackedByteArray()
	data.resize(src.size()*2)
	for i in src.size():
		var sample: int = src[i] if src[i] < 128 else src[i] - 256
		data.encode_s16(i*2, sample*256)
	var wav := AudioStreamWAV.new()
	wav.mix_rate = 11025
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.data = data
	wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
	wav.loop_end = src.size()
	return wav


func _synthesize(key: String, duration: float, loop := false) -> AudioStreamWAV:
	var samples := PackedFloat32Array()
	samples.resize(int(RATE * duration) + (LOOP_FADE if loop else 0))
	var random := RandomNumberGenerator.new()
	random.seed = key.hash()
	var bass := 0.0
	var mid := 0.0
	var air := 0.0
	for i in samples.size():
		var t := float(i) / RATE
		var noise := random.randf_range(-1.0, 1.0)
		bass = lerpf(bass, noise, 0.031)
		mid = lerpf(mid, noise, 0.21)
		air = lerpf(air, noise, 0.62)
		var sample := 0.0
		match key:
			"road":
				sample = 1.9 * bass + 0.38 * mid + 0.12 * air
				sample *= 0.93 + 0.13 * sin(TAU * 13.0 * t) + 0.08 * sin(TAU * 37.0 * t)
			"tread":
				# Dense irregular clatter, kept quieter than the base tyre bed.
				var chatter := absf(sin(TAU * 19.0 * t + 1.2 * sin(TAU * 3.0 * t)))
				sample = (1.2 * mid + .45 * (air - mid)) * (.35 + .65 * chatter * chatter)
			"wind":
				sample = (mid - bass + 0.24 * air) * (0.88 + 0.12 * sin(TAU * 3.0 * t))
			"ambience":
				# Low, diffuse urban atmosphere independent of RPM.
				sample = (1.8*bass+.32*mid) * (.85+.15*sin(TAU*1.5*t))
			"gravel":
				sample = (mid-bass+.38*air) * (.55+.45*pow(absf(sin(TAU*37*t)),4))
			"turbo":
				sample = air - mid + 0.10 * sin(TAU * 1820.0 * t + 0.7 * sin(TAU * 14.0 * t))
			"tyre":
				var squeal := TAU * 995.0 * t + 6.8 * sin(TAU * 13.0 * t) + 0.7 * sin(TAU * 51.0 * t)
				sample = (0.32 + bass) * sin(squeal) + 0.18 * sin(TAU * 1371.0 * t + sin(squeal))
				sample += 0.68 * (air - bass)
			"kerb":
				var since := fmod(t * 12.0, 1.0)
				sample = exp(-6.5 * since) * (sin(TAU * (11.0 - 4.0 * since) * since) + 1.6 * mid)
			"scrape":
				sample = mid + 0.8 * air + 0.18 * sin(TAU * 1750.0 * t + 4.5 * sin(TAU * 23.0 * t))
				sample *= 0.73 + 0.24 * sin(TAU * 31.0 * t) + bass
			"shift":
				sample = 0.47 * sin(TAU * (158.0 - 430.0 * t) * t) + mid + 0.31 * air
				sample += 0.56 * sin(TAU * 94.0 * t) * exp(-85.0 * absf(t - 0.058))
			"click": sample = sin(TAU * (700.0 - 1350.0 * t) * t)
			"count": sample = sin(TAU * 622.0 * t)
			"go": sample = sin(TAU * 1244.0 * t) + 0.7 * sin(TAU * 622.0 * t)
			"boost":
				sample = 1.6 * lerpf(mid, air, t) + 0.26 * sin(TAU * (110.0 + 390.0 * t) * t)
			"finish":
				for n in NOTES.size():
					var elapsed := t - n * 0.09
					if elapsed >= 0.0:
						sample += 0.40 * sin(TAU * NOTES[n] * elapsed) * exp(-6.4 * elapsed)
		if not loop:
			sample *= minf(1.0, minf(t, duration - t) * 220.0)
			if key != "finish":
				sample *= exp(-4.4 * t / duration)
		samples[i] = sample
	return _wav(samples, loop, key in ["road", "tread", "wind", "ambience"])


func _crash_key(wall: bool, severe: bool) -> String:
	return ("wall" if wall else "car") + ("_heavy" if severe else "")


func _crash(wall: bool, severe: bool) -> AudioStreamWAV:
	var samples := PackedFloat32Array()
	samples.resize(int(RATE * (0.82 if severe else 0.49)))
	var random := RandomNumberGenerator.new()
	random.seed = 541 if wall else 587
	# Suspension bottoms out. The body flexes at a lower frequency than the initial snap.
	var low := 0.0
	for i in samples.size():
		var t := float(i) / RATE
		low = lerpf(low, random.randf_range(-1.0, 1.0), 0.075)
		var phase := TAU * ((52.0 if wall else 65.0) * t + 3.7 * (1.0 - exp(-32.0 * t)))
		samples[i] = (sin(phase) + 0.35 * sin(2.0 * phase) + 1.2 * low) * exp(-13.0 * t)
		if severe and t > 0.095:
			var elapsed := t - 0.095
			var thud := TAU * (41.0 * elapsed + 2.6 * (1.0 - exp(-27.0 * elapsed)))
			samples[i] += 0.74 * sin(thud) * exp(-9.5 * elapsed)
	# Short, dense stone chatter vs. successive buckles and ringing sheet metal.
	for n in (26 if severe else 14):
		var buckle := n >= 14
		var delay := random.randf_range(0.11, 0.40) if buckle else n * (0.011 if wall else 0.016)
		var freq := random.randf_range(285.0, 1120.0)
		var level := 0.72 * exp(-4.5 * delay) if buckle else 1.35 * exp(-10.0 * delay)
		var decay := 25.0 if buckle else (90.0 if wall else 41.0)
		var start := int(delay * RATE)
		for i in mini(samples.size() - start, int(6.0 * RATE / decay)):
			var t := float(i) / RATE
			var noise := random.randf_range(-1.0, 1.0)
			var ring := sin(TAU * freq * t) * (0.15 if wall and not buckle else 0.46)
			samples[start + i] += (ring + noise * exp(-65.0 * t)) * level * exp(-decay * t)
	for i in samples.size():
		samples[i] = tanh(samples[i]) * minf(1.0, i / 14.0)
	return _wav(samples)


func _glass(count: int, duration: float, shower := false) -> AudioStreamWAV:
	# One sharp snap, a spreading web, or a longer cascade of loose fragments.
	var samples := PackedFloat32Array()
	samples.resize(int(RATE * duration))
	var random := RandomNumberGenerator.new()
	random.seed = 883 + count
	for n in count:
		var loose := shower and n >= 5
		var delay := 0.03 + n * (0.012 if shower else 0.021) * random.randf_range(0.78, 1.0)
		if loose:
			delay = 0.075 + (n - 5 + random.randf()) * 0.014
		var start := int(RATE * delay)
		var hz := random.randf_range(2900.0, 6700.0) if loose else random.randf_range(1600.0, 3800.0)
		var decay := 40.0 if loose else 105.0
		var level := 0.72 * exp(-2.6 * delay) if n else 1.0
		for i in mini(samples.size() - start, int(6.0 * RATE / decay)):
			var t := float(i) / RATE
			var snap := random.randf_range(-1.0, 1.0) * exp(-240.0 * t)
			var ring := sin(TAU * hz * t) * (0.88 if loose else 0.42)
			samples[start + i] += (snap + ring) * level * exp(-decay * t) * minf(1.0, t * 4000.0)
	for i in samples.size():
		samples[i] = tanh(samples[i])
	return _wav(samples)


func set_levels(engine: float, effects: float) -> void:
	_engine_level = clampf(engine, 0.0, 1.0)
	_effects_level = clampf(effects, 0.0, 1.0)
	if not _buses.is_empty():
		AudioServer.set_bus_volume_linear(AudioServer.get_bus_index(_engine_bus), _engine_level)
		AudioServer.set_bus_volume_linear(AudioServer.get_bus_index(_effects_bus), _effects_level)


func _mix(key: String, pitch: float, level: float) -> void:
	var player: AudioStreamPlayer = _voices[key]
	if not player.playing:
		if level <= 0.0004:
			return
		player.pitch_scale = pitch
		player.volume_db = -80.0
		player.play()
	player.pitch_scale = lerpf(player.pitch_scale, pitch, _blend)
	player.volume_linear = lerpf(player.volume_linear, level, _blend)
	if player.volume_linear < 0.0004:
		player.stop()


func _play(key: String, level: float, pitch := 1.0) -> void:
	var player: AudioStreamPlayer = _voices[key]
	player.volume_linear = level
	player.pitch_scale = pitch
	player.play()


func event(name: String) -> void:
	if not (_muted or _paused or _unfocused) and CUES.has(name) and _voices.has(name):
		_play(name, CUES[name])


func _gear_for(speed: float, current: int, gears: Array = GEARS) -> int:
	while current < gears.size() - 1 and speed >= gears[current]:
		current += 1
	while current > 0 and speed < gears[current - 1] - 10.0:
		current -= 1
	return current


# In the city, x is listener-right and y is listener-forward; legacy tracks
# retain their circuit-relative stereo coordinates.
func _listener_space(world: Vector2, heading: float) -> Vector2:
	return Vector2(world.dot(Vector2(cos(heading),-sin(heading))),world.dot(Vector2(-sin(heading),-cos(heading))))


func _offset(source: Dictionary, me: Dictionary, length: float) -> Vector2:
	if source.has("cityX") and me.has("cityX"):
		return _listener_space(Vector2(source.cityX-me.cityX,source.cityZ-me.cityZ),me.heading)
	return Vector2(source.x - me.x, wrapf(source.s - me.s, -0.5 * length, 0.5 * length))


func _pan_for(offset: Vector2) -> float:
	return 0.84 * offset.x / sqrt(3.0 + offset.x * offset.x + 0.16 * offset.y * offset.y)


func _relative_velocity(source: Dictionary, me: Dictionary) -> Vector2:
	var relative := Vector2(me.get("vx", 0.0) - source.get("vx", 0.0), me.v - source.v)
	if source.has("cityX") and me.has("cityX"):
		var world := Vector2(me.get("worldVX",0.0)-source.get("worldVX",0.0),me.get("worldVZ",0.0)-source.get("worldVZ",0.0))
		relative = _listener_space(world,me.heading)
	return relative


func _doppler(offset: Vector2, source: Dictionary, me: Dictionary) -> float:
	var closing := offset.dot(_relative_velocity(source,me)) / maxf(3.5, offset.length())
	return clampf(343.0 / (343.0 - closing), 0.85, 1.17)


func _falloff(distance: float) -> float:
	return (1.0 - smoothstep(38.0, 74.0, distance)) / (1.0 + distance * 0.08)


func _glass_sound(car: Dictionary, me: Dictionary, length: float) -> void:
	var hit: Dictionary = car.impact
	var pane: int = hit.get("pane", -1)
	var fracture: int = hit.get("fracture", 0)
	if fracture < 1 or fracture > 3 or pane < 0 or pane > 3:
		return
	# Laminated windshields retain the fragments, even at maximum damage.
	var cue := 4 if fracture == 3 and pane != 0 else fracture
	var origin := int(hit.get("zone", 1)) % 3 - 1
	var pan := -0.78 if pane == 2 else (0.78 if pane == 3 else origin * 0.4)
	var level := 0.14 + 0.065 * cue
	var pitch := (0.84 if pane == 0 else (0.94 if pane == 1 else 1.0)) + (int(hit.id) % 5) * 0.015
	if car.id != me.id:
		var offset := _offset(car, me, length)
		offset.x += pan
		offset.y += 1 if pane == 0 else (-1 if pane == 1 else -origin)
		var gain := 0.72 * _falloff(offset.length())
		if gain < 0.015:
			return
		level *= gain
		pan = _pan_for(offset)
		pitch *= _doppler(offset, car, me)
	var key := "glass%d" % car.slot
	_pan[key].pan = pan
	_voices[key].stream = _bank[GLASS[cue]]
	_play(key, level, pitch)


func _impact(car: Dictionary, me: Dictionary, time: float, length: float) -> void:
	if car.get("impact") == null:
		return
	var hit: Dictionary = car.impact
	if hit.at > time or time - hit.at > 0.25:
		return
	# One body impact per incident and one fracture per participant. Consume
	# muted and distant contacts too, so repeated snapshots can't replay them.
	var seen: int = _seen.get(hit.id, 0)
	var bit := 1 << int(car.slot)
	if seen & bit:
		return
	_seen[hit.id] = seen | bit
	if _seen.size() > 32:
		_seen.erase(_seen.keys().front())
	if _muted or _paused or _unfocused or _effects_level == 0.0:
		return
	_glass_sound(car, me, length)
	if seen:
		return
	var local: bool = car.id == me.id
	var lane := 0 if local else 1
	if time < _next_hit[lane]:
		return
	var power := clampf(hit.power, 0.0, 1.0)
	var key := "hit" if local else "near_hit"
	var pan: float = hit.side * (0.62 if hit.end == 0 else 0.40)
	var level := 0.20 + power * 0.60
	var pitch := 1.20 - power * 0.36 + (int(hit.id) % 5 - 2) * 0.022
	if not local:
		var offset := _offset(car if me.has("cityX") and not hit.has("cityX") else hit, me, length)
		level *= 0.72 * _falloff(offset.length())
		if level < 0.012:
			return
		pan = _pan_for(offset)
		pitch *= _doppler(offset, car, me)
	else:
		_duck = power * 0.62
		if hit.end < 0:
			pitch *= 0.92
	_next_hit[lane] = time + 0.15
	_pan[key].pan = pan
	_voices[key].stream = _bank[_crash_key(hit.kind == "wall", power >= 0.70)]
	_play(key, level, pitch)


func _surface_mix(car: Dictionary, shoulder: float, speed: float) -> Dictionary:
	var spec: Array = SURFACES.get(car.get("roadSurface","asphalt"),SURFACES.asphalt)
	var rough := clampf(car.get("roadRoughness",car.get("roughness",spec[2])),0.0,1.0)
	var grip := clampf(car.get("roadGrip",1.0),.3,1.1)
	var rolling := clampf(speed/65.0,0.0,1.0)
	var fast := clampf(speed/250.0,0.0,1.2)
	return {
		"base": (.18*spec[0]+.045*rough+.055*shoulder)*sqrt(fast),
		"pitch": spec[1]*(.51+.98*fast)+.14*shoulder,
		"texture": .12*spec[4]*rolling*(.4+.6*rough),
		"texture_pitch": spec[1]*(.55+1.1*fast),
		"particles": .25*rolling*maxf(shoulder,spec[3]),
		"squeal": spec[5]*(.7+.3*grip),
	}


func _slip(car: Dictionary) -> float:
	var lateral := atan2(absf(car.get("vx",0.0)),maxf(2.0,car.v))
	var skid := maxf(smoothstep(.06,.34,lateral),.85 if car.drift else 0.0)
	skid = maxf(skid,.28 if car.get("brake",false) else 0.0)
	skid = maxf(skid,clampf(absf(car.get("yawKick",0.0))*2.5,0.0,1.0))
	return skid * clampf(car.v*3.6/65.0,0.0,1.0)


# Engine speed follows driveline gear ratio, with clutch-slip launch, load
# interruption on upshift and a brief rev-match on downshift.
func _motor(key: String, car: Dictionary, speed: float, level: float, doppler: float, dt: float, local: bool) -> void:
	var model: String = car.get("model","zr27")
	if not PROFILES.has(model):
		model = "zr27"
	var spec: Dictionary = PROFILES[model]
	var intake_key := "intake" if local else key + "_intake"
	if not _motors.has(key) or _motors[key].model != model:
		_motors[key] = {"model":model,"gear":0,"rpm":spec.idle,"load":.16,"shift":0.0,"down":false,"gas":false,"lift":0.0,"started":false}
		for layer: Array in [[key,"_engine"],[intake_key,"_intake"]]:
			_voices[layer[0]].stop()
			_voices[layer[0]].stream = _bank[model+layer[1]]
	var state: Dictionary = _motors[key]
	var old: int = state.gear
	var reversing: bool = car.get("reverse",false)
	var gas: bool = (car.get("gas",false) or car.boost) and not car.get("brake",false)
	state.gear = 0 if reversing else _gear_for(speed,old,spec.gears)
	state.shift = maxf(0.0,state.shift-dt)
	if state.started and old != state.gear:
		state.shift = SHIFT_TIME
		state.down = old > state.gear
		if local and gas and not state.down:
			_play("shift",.16,.92+.035*state.gear)
	if state.started and state.gas and not gas and state.rpm > spec.idle+1500 and model == "golf":
		state.lift = 1.0
	state.gas = gas
	state.lift = maxf(0.0,state.lift-dt*4.8)
	var shifting: bool = state.shift > 0.0
	var target_load := .05 if car.get("stun",0.0)>0 else .08 if shifting and not state.down else .10 if car.get("brake",false) else 1.12 if car.boost else 1.0 if gas else .20
	var launch := 1100.0*target_load*(1.0-smoothstep(0.0,24.0,speed))
	var coupled: float = spec.red*speed/(38.0 if reversing else spec.gears[state.gear])
	var target_rpm := clampf(maxf(spec.idle+launch,coupled)+(240.0 if car.drift else 0.0)+(420.0*state.shift/SHIFT_TIME if shifting and state.down else 0.0),spec.idle,3900.0 if reversing else spec.red*1.025)
	state.rpm = lerpf(state.rpm,target_rpm,1.0-exp(-dt/(.055 if shifting and not state.down else .11))) if state.started else target_rpm
	state.load = lerpf(state.load,target_load,1.0-exp(-dt/.07)) if state.started else target_load
	state.started = true
	var rev := clampf((state.rpm-spec.idle)/(spec.red-spec.idle),0.0,1.0)
	var load_factor: float = state.load
	var pitch: float = state.rpm/3000.0*doppler*(1.0 if local else .93+posmod(car.slot*3,7)*.024)
	_mix(key,pitch,level*(.09+.071*rev+.12*load_factor))
	_mix(intake_key,pitch,level*(.019+.08*load_factor)*(.38+.62*rev))
	if local:
		_mix("acoustic",.47+rev*1.42,level*(.029+.022*load_factor*(1.0-.45*rev)))
		_mix("turbo",.73+.55*speed/250.0,.18 if car.boost else .07*load_factor*rev+.10*state.lift if model=="golf" else 0.0)


func _rival(index: int, car: Dictionary, me: Dictionary, offset: Vector2, dt: float) -> void:
	var key := "rival%d" % index
	var pan := lerpf(_pan[key].pan, _pan_for(offset), _blend)
	_pan[key].pan = pan
	_pan[key + "_fx"].pan = pan
	var speed := clampf(car.v * 3.6, 0.0, 300.0)
	var gain := .54 * _falloff(offset.length()) * (1.0 - _duck)
	var doppler := _doppler(offset, car, me)
	_motor(key,car,speed,gain,doppler,dt,false)
	var material := _surface_mix(car,clampf(car.get("roadShoulder",0.0),0,1),speed)
	_mix(key + "_road",material.pitch*doppler,gain*(material.base+.22*material.texture))
	_mix(key + "_tyre",doppler*(.81+speed*.0012),gain*.25*_slip(car)*material.squeal)
	_mix(key + "_scrape",doppler*(.70+speed*.002),gain*.24*car.get("grind",0.0))
	# A pass-by uses all relative motion, including a perpendicular crossing.
	var relative := _relative_velocity(car,me)
	var closing := offset.dot(relative)/maxf(3.5,offset.length())
	var near := clampf(1.0-offset.length()/24.0,0.0,1.0)
	_mix(key+"_rush",(.88+.28*tanh(closing/13.0))*doppler,gain*.36*near*near*clampf(relative.length()/24.0,0.0,1.0))


func drive(cars: Array, me: Dictionary, race_time: float, length: float, legacy := true) -> void:
	if race_time < _last_time:
		return
	_last_time = race_time
	# Render time smooths gain even between consecutive 20 Hz LAN snapshots.
	var dt := get_process_delta_time()
	if dt <= 0.0:
		dt = 1.0 / 60.0
	_blend = 1.0 - exp(-21.0 * dt)
	_duck = maxf(0.0, _duck - dt * 2.1)
	_impact(me, me, race_time, length)
	for car: Dictionary in cars:
		if car.id != me.id:
			_impact(car, me, race_time, length)
	if _muted or _paused or _unfocused:
		return

	var s := fposmod(me.s, maxf(length,1.0)) if legacy else 0.0
	var gallery := smoothstep(765.0, 779.0, s) * (1.0 - smoothstep(926.0, 940.0, s)) if legacy else 0.0
	_tunnel.wet = lerpf(_tunnel.wet, 0.40 * gallery, _blend)
	var speed := clampf(me.v * 3.6,0.0,300.0)
	var body := 1.0-_duck
	_motor("engine",me,speed,body,1.0,dt,true)
	var roll := speed/250.0
	var shoulder := clampf(me.get("roadShoulder",0.0),0.0,1.0) if not legacy else smoothstep(6.88,7.48,absf(me.x))
	var material := _surface_mix(me,shoulder,speed)
	_mix("wind",.73+.54*roll,body*(.24*pow(roll,1.6)+(.07 if me.boost else 0.0)))
	_mix("road",material.pitch,body*material.base)
	_mix("tread",material.texture_pitch,body*material.texture)
	_mix("tyre",(.86 if me.drift else .68)+.39*roll,.34*_slip(me)*material.squeal)
	_mix("ambience",1.0,.035*(1.0-.60*roll) if not legacy else 0.0)
	_mix("gravel",.68+.55*roll,body*material.particles if not legacy else 0.0)
	var side := signf(me.x)
	if not legacy:
		var hit: Variant = me.get("impact")
		side = float(hit.side) if hit != null and race_time-hit.at < 0.4 else 0.0
	_pan.edge.pan = lerpf(_pan.edge.pan,0.61*side,_blend)
	var kerb := smoothstep(6.88,7.48,absf(me.x))*smoothstep(2.0,15.0,me.v) if legacy else 0.0
	# Twelve bumps per PCM loop, one bump per red/white slab in the scenery.
	_mix("kerb", maxf(0.30, me.v * 640.0 / (12.0 * maxf(length,1.0))), 0.28 * kerb)
	_mix("scrape", 0.68 + 0.58 * roll, 0.38 * me.get("grind", 0.0))

	var audible := 0
	for car: Dictionary in cars:
		if car.id == me.id or car.finish != null:
			continue
		var offset := _offset(car, me, length)
		if offset.length_squared() >= 74.0 * 74.0:
			continue
		# Stable slots survive a peer disconnect and array reordering.
		var index := posmod(car.slot - me.slot, RIVALS + 1) - 1
		if index >= 0:
			audible |= 1 << index
			_rival(index, car, me, offset, dt)
	for i in RIVALS:
		if audible & (1 << i) == 0:
			var key := "rival%d" % i
			_mix(key, 1.0, 0.0)
			_mix(key + "_intake",1.0,0.0)
			_mix(key + "_rush",1.0,0.0)
			_mix(key + "_road", 1.0, 0.0)
			_mix(key + "_tyre", 1.0, 0.0)
			_mix(key + "_scrape", 1.0, 0.0)


func stop_engine() -> void:
	_motors.clear()
	_duck = 0.0
	_tunnel.wet = 0.0
	for key: String in _voices:
		if key != "click" and key != "finish":
			_voices[key].stop()


func reset_race() -> void:
	stop_engine()
	_seen.clear()
	_last_time = -INF
	_next_hit.fill(-INF)
	for panner: AudioEffectPanner in _pan.values():
		panner.pan = 0.0
	if _voices.has("finish"):
		_voices.finish.stop()


func _silence() -> void:
	stop_engine()
	for player: AudioStreamPlayer in _voices.values():
		player.stop()


func mute(value: bool) -> void:
	_muted = value
	if value:
		_silence()


func _notification(what: int) -> void:
	match what:
		NOTIFICATION_APPLICATION_PAUSED: _paused = true
		NOTIFICATION_APPLICATION_RESUMED: _paused = false
		NOTIFICATION_APPLICATION_FOCUS_OUT: _unfocused = true
		NOTIFICATION_APPLICATION_FOCUS_IN: _unfocused = false
		_: return
	if _paused or _unfocused:
		_silence()
