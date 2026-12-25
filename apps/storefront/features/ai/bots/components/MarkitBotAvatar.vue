<script setup lang="ts">
withDefaults(defineProps<{
  color: string
  eyes: 'dot' | 'bar' | 'dash'
  face: 'visor' | 'capsule' | 'bevel'
  angle?: number
}>(), { angle: -24 })
</script>

<template>
  <span class="mascot" :style="{ '--shell': color, '--angle': angle + 'deg' }" aria-hidden="true">
    <span class="ground" />
    <span class="parcel">
      <span class="panel side left" />
      <span class="panel side right" />
      <span class="panel lid" />
      <span class="panel base" />
      <span class="panel back" />
      <span class="panel front">
        <span class="shipping-label">
          <span class="screen" :class="face">
            <span class="eyes" :class="eyes"><i /><i /></span>
          </span>
        </span>
      </span>
    </span>
  </span>
</template>

<style scoped>
.mascot {
  --depth: .35em;
  --width: .78em;
  --height: .53em;
  --edge: color-mix(in srgb, var(--shell), #302521 28%);
  --shade: color-mix(in srgb, var(--shell), #302521 44%);
  --tape: color-mix(in srgb, var(--shell), #f3e5c8 58%);
  display: inline-block;
  position: relative;
  flex: none;
  width: 1em;
  height: 1em;
  line-height: 1;
  perspective: 3em;
  perspective-origin: 50% 45%;
}
.ground {
  position: absolute;
  left: 14%;
  right: 14%;
  bottom: 5%;
  height: .11em;
  border-radius: 50%;
  background: radial-gradient(ellipse, #2019274a, transparent 71%);
}
.parcel {
  position: absolute;
  inset: .25em auto auto .11em;
  width: var(--width);
  height: var(--height);
  transform: rotateX(-19deg) rotateY(var(--angle));
  transform-style: preserve-3d;
}
.panel {
  position: absolute;
  display: block;
  backface-visibility: hidden;
}
.front, .back {
  inset: 0;
  border-radius: .018em;
  box-shadow: inset 0 .007em #ffffff54, inset 0 -.018em .044em #281d2223;
}
.front {
  transform: translateZ(calc(var(--depth) / 2));
  background: linear-gradient(150deg, color-mix(in srgb, var(--shell), white 31%), var(--shell) 55%, var(--edge));
}
.back {
  transform: rotateY(180deg) translateZ(calc(var(--depth) / 2));
  background:
    linear-gradient(90deg, transparent 41%, var(--tape) 41% 59%, transparent 59%) top / 100% 25% no-repeat,
    linear-gradient(145deg, var(--shell), var(--edge));
}
.side {
  top: 0;
  left: 50%;
  width: var(--depth);
  height: 100%;
  border-radius: .018em;
  background: linear-gradient(120deg, var(--edge), var(--shade));
}
.side::after {
  content: '';
  position: absolute;
  inset: auto 15% 13% auto;
  width: .10em;
  height: .10em;
  clip-path: polygon(50% 0, 100% 48%, 68% 48%, 68% 100%, 32% 100%, 32% 48%, 0 48%);
  background: #30252165;
}
.right { transform: translateX(-50%) rotateY(90deg) translateZ(calc(var(--width) / 2 - .003em)); }
.left { transform: translateX(-50%) rotateY(-90deg) translateZ(calc(var(--width) / 2 - .003em)); }
.lid, .base {
  left: 0;
  width: 100%;
  height: var(--depth);
  border-radius: .014em;
}
.lid {
  top: 0;
  transform: translateY(-50%) rotateX(90deg);
  background:
    linear-gradient(90deg, transparent 41%, var(--tape) 41% 59%, transparent 59%),
    linear-gradient(90deg, color-mix(in srgb, var(--shell), white 32%) 49.5%, var(--edge) 49.5% 50.5%, color-mix(in srgb, var(--shell), white 24%) 50.5%);
}
.base { top: 100%; transform: translateY(-50%) rotateX(-90deg); background: var(--shade); }
.front::before {
  content: '';
  position: absolute;
  inset: 0 41% auto;
  height: 25%;
  background: var(--tape);
}
.shipping-label {
  position: absolute;
  inset: 23% 15% 15%;
  border-radius: .021em;
  background: #faf6eb;
  box-shadow: 0 .012em .023em #30252132;
}
.shipping-label::after {
  content: '';
  position: absolute;
  inset: auto 52% 10% 8%;
  height: .033em;
  background: repeating-linear-gradient(90deg, #302a29 0 .009em, transparent .009em .018em, #302a29 .018em .023em, transparent .023em .031em);
}
.screen {
  position: absolute;
  inset: 13% 8% 29%;
  display: grid;
  place-items: center;
  border-radius: .035em;
  background: linear-gradient(155deg, #353045, #211d2c 70%);
  box-shadow: inset 0 .015em .024em #171421a6, 0 .011em #ffffff4d;
}
.screen.capsule { border-radius: 1em; }
.screen.bevel {
  border-radius: 0;
  clip-path: polygon(9% 0, 91% 0, 100% 20%, 100% 80%, 91% 100%, 9% 100%, 0 80%, 0 20%);
}
.eyes { display: flex; align-items: center; gap: .117em; }
.eyes i { display: block; width: .050em; height: .050em; border-radius: 50%; background: #f4f0ff; }
.eyes.bar i { width: .043em; height: .082em; border-radius: 1em; }
.eyes.dash i { width: .066em; height: .033em; border-radius: .012em; }
</style>
