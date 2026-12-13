# Fighting Instincts: How Timing, Evasion and Movement Actually Work

Research notes behind **Fight IQ: Muay Thai Instinct & Reflex Trainer**. Each section ends with how the trainer uses it.

> The project started as a game and became a training tool: you shadowbox in front of your webcam and the app times your real body against a 3D opponent. Sections that name a mode marked *(planned)* describe what is still to be built.

---

## 1. Why "reacting" is too slow, and what experts do instead

A fighter can't wait to see the fist and then move. The numbers:

| What | Typical time |
|---|---|
| Simple visual reaction (light → press) | ~200–330 ms, depending on the test ([review of RT studies](https://pubmed.ncbi.nlm.nih.gov/20300032/)) |
| Simple auditory reaction | usually ~40–50 ms faster than visual in the same people |
| Choice reaction (2, 4, 8 options) | grows with the number of options (Hick–Hyman law) |
| A punch from start to impact | a few hundred ms. In one amateur-boxer study the jab was fastest at ~0.4 s ([punch kinematics](https://clok.uclan.ac.uk/3757/1/piorkowski-et-al-2011-punch-kinematics.pdf)) |

A choice reaction with several options eats most of that window, and you still have to move your head after you decide. So **the defense has to start before the strike is fully visible.** Experts get there by:

1. **Reading advance kinematic cues (telegraphs).** Expert karateka who were blocking real attacks could predict kicks and punches from the attacker's early movement. At the earliest cut-off point, even from a still opponent, only the experts were above chance ([Rosalie & Müller 2013, in-situ occlusion](https://research-repository.rmit.edu.au/articles/journal_contribution/Timing_of_in_situ_visual_information_pick-up_that_differentiates_expert_and_near-expert_anticipation_in_a_complex_motor_skill/27461088)). Practice teaches martial artists to anticipate from kinematics, not from the face ([Frontiers 2024](https://www.frontiersin.org/articles/10.3389/fspor.2024.1468209/full)).
2. **Using situational probabilities.** Experts also predict from context: an opponent's habits, the score, ring position. Abernethy and colleagues showed this works even with no movement information at all ([anticipation & priors review](https://pmc.ncbi.nlm.nih.gov/articles/PMC4591475)).
3. **Cutting down their real options.** If you already know "this opponent never kicks off the lead leg", you are choosing between fewer options, and fewer options means a faster choice.

**→ In the trainer:** every one of the 41 animations has a *telegraph* key (frame 15) before the *impact* key (frame 30). The game measures how fast you respond **from the start of the telegraph**, and difficulty shrinks the telegraph (shorter and smaller) as you improve. **Blind Read** mode *(planned)* cuts the picture to black mid-telegraph, the "temporal occlusion" method from the research. You have to name the strike from the windup alone.

---

## 2. The telegraphs of Muay Thai, by strike

What a trained eye picks up in the first ~100–200 ms:

| Strike | Main telegraphs |
|---|---|
| Jab | lead shoulder rises/rolls forward, small weight shift to the lead foot, chin tucks |
| Cross | rear heel lifts, rear hip and shoulder start turning in, head moves to the centre line |
| Hook | lead elbow lifts away from the ribs, shoulders load (turn away first), weight drops onto the lead leg |
| Uppercut | dip at the knees or a level change, rear hand drops a little |
| Overhand | rear shoulder lifts and loops up, head moves off-line to the lead side |
| Spinning back fist / elbow | lead foot steps across, head starts to turn before the shoulders |
| Elbows | hand rises above the eye line, elbow points up/out, short step in |
| Teep | knee lifts straight up (chambers), hips stay square, body leans back a little |
| Roundhouse | support foot opens/turns out, hips open, the arm on the kicking side swings down to counterbalance |
| Switch kick | quick hop/stance switch (feet trade places) just before the hip turn |
| Knees | hands reach to grab or frame, hips push forward, lean back |
| Flying knee | sudden lowering and a step in, then a jump |

The single most useful cue across Muay Thai kicks is the **hip and support-foot turn**, because the pelvis has to rotate fast to make a powerful roundhouse ([Gavagan & Sayers 2017, roundhouse kinematics: Muay Thai vs Karate vs Taekwondo](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5571909/)).

**→ In the trainer:** each move's frame-15 pose was authored to show these exact cues, and the coach tells you which body part gave the strike away.

---

## 3. Where to look: the "visual pivot"

Eye-tracking studies across combat sports agree:

- Expert boxers fixate the **centre of the opponent's body** and use peripheral vision to see the hands and feet start. Ripoll called this the *visual pivot* ([review, Frontiers 2020](https://www.frontiersin.org/articles/10.3389/fspor.2020.00040/pdf)).
- Expert karateka fixate the **head and torso** and make fewer eye movements ([Milazzo et al. 2016, via PMC review](https://pmc.ncbi.nlm.nih.gov/articles/PMC7739574)).
- Advanced judokas fixate mostly the **chest**. To see both of an opponent's hands at once you need roughly a 30–40° field of view.
- Kendo masters use *enzan no metsuke* ("looking at the far mountain"): a fixed central gaze with the whole body seen in the periphery.

These studies have small samples, so treat the details as suggestive. But the direction is consistent: **soft central focus beats chasing hands with your eyes.**

**→ In the trainer:** **Peripheral Vision** mode *(planned)* places a fixation mark on the opponent's chest that changes now and then (you must confirm the change), while cues flash at the screen edges. If you look away, you miss the central check.

---

## 4. Feints: the instinct *not* to react

A feint is a deliberate change in movement meant to make the real action harder to predict ([deception in sport](https://sportsmedicine-open.springeropen.com/articles/10.1186/s40798-024-00730-8)). Two separate skills are involved:

- **Sensitivity:** telling a real start from a fake one (signal detection: *d′*).
- **Bias and inhibition:** whether you jump at everything. This is response inhibition, tested in the lab with go/no-go tasks. Higher-level athletes in fast sports do better at it ([go/no-go in athletes](https://www.frontiersin.org/articles/10.3389/fpsyg.2019.02838/pdf); [anticipation-inhibition in basketball](https://www.nature.com/articles/s41598-022-11580-3.pdf)).

A fighter who bites on every feint gets drawn into a fake jab and then kicked in the head.

**→ In the trainer:** the **Feint Trap** system. Opponents throw half-telegraphs that stop or change into another strike (fake jab → head kick, fake teep → cross, hip twitch → nothing). Your **feint discipline** is scored separately from your speed, using the signal-detection split: did you read the fake (sensitivity), or did you just jump less (bias)?

---

## 5. Timing is not speed

Being fast is useless if you're early or late. Muay Thai timing is about **windows**:

- **Teep as they step in:** the defensive teep stops the opponent's momentum as they come forward. It also works when their leg starts to rise for a kick, because they are on one leg ([8 Limbs: teep timing](https://8limbsus.com/muay-thai-thailand/sylvies-tips-working-on-your-teeps); [Fairtex teep guide](https://www.fairtex.com/blogs/news/muay-thai-teep-mastery-timing-power-and-control)).
- **Counter on the return:** a strike is weakest, and its thrower most open, while it retracts.
- **Catch the kick at the peak:** a kick is caught at the end of its arc, not on the way up.

### Rhythm and the Sarama

Thai fighters move to a rhythm: the "rock" or bounce, weight shifting front to back. The **Sarama** band plays every fight live: a *pi java* reed oboe leads, *klong khaek* drums drive, *ching* cymbals keep the pulse. The tempo is slow and stately for the Wai Kru, rises when the fight starts, and gets more frantic as the action builds ([Sarama on Wikipedia](https://en.wikipedia.org/wiki/Sarama_(Thai_music)); [Muay Thai Citizen](https://www.muaythaicitizen.com/?p=4841)). Reading an opponent's beat lets you time entries. **Breaking** your own beat (a half-beat, a pause, a double step) hides your timing.

**→ In the trainer:** **Timing Master** *(planned)* scores the *millisecond offset* from the ideal moment (the weight transfer), not raw speed. Opponents bounce to a beat, then break it. The **Thai Arena** layer *(planned)* plays a synthesized Sarama that speeds up toward the end of each round, adds crowd noise, and has corner calls.

---

## 6. Distance and angles

Most defense isn't blocking. It's **not being where the strike lands**:

- Straight attacks (jab, cross, teep, straight knee) are beaten by **angling off** with a pivot or side step, so the line misses you and you have an angle to counter.
- Circular attacks (hook, roundhouse) are beaten by **leaving range** (step back, lean back) or by **closing** inside the arc, never by drifting into the arc.
- On the ropes or in the corner you can't step back, so the answer is to **pivot out**.

**→ In the trainer:** **Movement Intelligence** *(planned)* puts you in ring situations (centre, ropes, corner, against an orthodox or southpaw opponent) and asks for the right movement. After each rep it explains *why*. With the camera on, it checks that you actually moved your feet and body.

---

## 7. Defense → offense: the counter reflex

Elite fighters don't think "defend, then decide what to throw". The pair is chunked into one move: **check → return kick**, **catch → sweep or cross**, **slip → hook**. This chunking is why their counters feel instant.

**→ In the trainer:** counter detection. A correct defense opens a counter window; the camera checks that you fire back and that the other hand stays at your chin. Your own drill chains *(Custom Drill Builder, planned)* will run on a loop.

---

## 8. Fatigue and pressure

Research on fatigue and decisions is mixed, but a common finding is that tired athletes **decide faster but make more errors** ([fatigue & decision making, JSSM](https://www.jssm.org/jssm-08-259.xml-abst); [MMA fatigue & reaction time](https://pmc.ncbi.nlm.nih.gov/articles/PMC6994193)). Round 4 in Thailand is where fights are decided, so your reads have to survive a high heart rate.

**→ In the trainer:** **Fatigue Mode** *(planned)* is a short burst of hard work (timed by you, or by your heart rate if you connect a strap or watch), then an instant reaction set. The trainer compares your fresh and tired numbers as your **Fatigue Index**. **Focus Under Pressure** adds noise, flashing lights and wrong corner calls (the corner yells "check!" at a jab).

---

## 9. How to train perception so it transfers

This is what decided the trainer's design:

- **Sport-specific beats generic.** Video-based temporal-occlusion training gave large gains in anticipation that also showed up on field tests ([Müller et al. 2024, meta-analysis](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11467115/)). Generic "brain training" shows very limited transfer ([Fransen 2024](https://link.springer.com/article/10.1007/s40279-024-02060-x)). Even good training improves lab tests more than real games (effect size 1.51 in the lab vs 0.65 in games, [Zhu et al. 2024](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11505547/)). **So the trainer uses real Muay Thai movement, not abstract shapes.**
- **Couple perception with action.** Training should keep the link between what you see and how you move ([Pinder et al. 2011, representative learning design](https://www.aut.ac.nz/__data/assets/pdf_file/0007/380698/Representative-Learning-Design-and-Functionality-of-Research-and-Practice-in-Sport.pdf)). **So the camera is the main input: you physically slip, duck, block, check, move and counter.**
- **Use cue highlighting at first, then fade it.** Red highlights on the key body part helped badminton novices ([Hagemann et al. 2006](https://www.bisp-surf.de/Record/PU201102001437)), but later studies found colour cueing inconsistent, and implicit learning held up best under stress ([Abernethy et al. 2012](https://typeset.io/pdf/perceptual-training-methods-compared-the-relative-efficacy-12m6m0e7qm.pdf)). **So in Telegraph Reading mode the highlight fades while you read the strikes and comes back when you miss, and the patterns (habits, sequences) are left for you to discover.**

**Honest limit:** an app can train recognition, timing, discipline and decisions. It cannot replace pad work, technical coaching and controlled sparring. Use it as the "eyes" part of your training.

---

## 10. The instinct list → what the trainer measures

| Instinct | What is measured | Where |
|---|---|---|
| Reading telegraphs early | Reaction time (ms) from the first movement of the telegraph to the start of your movement, per strike and per kind of strike ("high kicks from your left") | Every mode; Telegraph Reading |
| Being ready in time | How long before impact your defence was in place; late and too-early resets | Every mode |
| Right defence for the strike | Defended / wrong defence / hit, best answer rate | Every mode |
| Not biting on feints | Feints ignored vs reacted to; flinches when nothing was thrown | Feint Traps, Reflex Rounds |
| Angles and range | Pivots, lateral steps and step-backs detected by the camera | Every mode |
| Countering with the guard up | Counter rate and delay after a defence; which hand drops on which strike | Every mode |
| Predictability | How often you answer an attack the same way (the adaptive opponent sets traps for it) | Reflex Rounds |
