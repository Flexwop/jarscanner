import type { Evidence } from '../findings';

export interface Secret {
  rule: string;
  evidence: Evidence;
}

export interface Address {
  text: string;
  // issued the game token (Mojang, Microsoft)
  isIssuer: boolean;
  evidence: Evidence;
}

export interface OpenField {
  key: string;
  owner: string;
  member: string;
}

/** Set of bits. BigInt, because nearly all the work is joining and comparing sets. */
export type Labels = bigint;

export const noLabels: Labels = 0n;
/** came in as a parameter */
export const parameter: Labels = 1n;
/** sends what is written to it */
export const connection: Labels = 2n;

const maxOfKind = 200;
const first = 8;

// 200 bits per kind, more are dropped
class Kind<Item> {
  readonly items: Item[] = [];
  readonly mask: Labels;
  readonly #shift: number;

  constructor(index: number) {
    this.#shift = first + index * maxOfKind;
    this.mask = ((1n << BigInt(maxOfKind)) - 1n) << BigInt(this.#shift);
  }
  add(item: Item): Labels {
    if (this.items.length >= maxOfKind) return noLabels;
    return this.bit(this.items.push(item) - 1);
  }
  bit(index: number): Labels {
    return 1n << BigInt(this.#shift + index);
  }
  in(labels: Labels): Item[] {
    if ((labels & this.mask) === noLabels) return [];
    return this.items.filter((_, index) => (labels & this.bit(index)) !== noLabels);
  }
}

const width = BigInt(maxOfKind);

export class LabelTable {
  // a file name etc., only what's read from it is the secret
  readonly #names = new Kind<Secret>(0);
  readonly #secrets = new Kind<Secret>(1);
  // object with a secret in a field
  readonly #holders = new Kind<Secret>(6);
  readonly #texts = new Kind<Address>(2);
  readonly #targets = new Kind<Address>(3);
  readonly #lambdas = new Kind<string>(4);
  readonly #fields = new Kind<OpenField>(5);
  readonly #fieldLabels = new Map<string, Labels>();
  readonly #lambdaLabels = new Map<string, Labels>();
  readonly #addressLabels = new Map<string, Labels>();
  // `example.com` could also be a file name, these can't
  #webTexts = noLabels;
  readonly secretMask = this.#secrets.mask;
  readonly holderMask = this.#holders.mask;
  readonly targetMask = this.#targets.mask;
  readonly lambdaMask = this.#lambdas.mask;

  secret(secret: Secret, isName: boolean): Labels {
    const label = this.#secrets.add(secret);
    this.#names.items.push(secret);
    return isName ? label >> width : label;
  }

  address(address: Address): Labels {
    const known = this.#addressLabels.get(address.text);
    if (known !== undefined) return known;
    const label = this.#texts.add(address);
    this.#targets.items.push(address);
    if (address.text.includes('://')) this.#webTexts |= label;
    this.#addressLabels.set(address.text, label);
    return label;
  }

  lambda(key: string): Labels {
    const known = this.#lambdaLabels.get(key);
    if (known !== undefined) return known;
    const label = this.#lambdas.add(key);
    this.#lambdaLabels.set(key, label);
    return label;
  }

  field(field: OpenField): Labels {
    const known = this.#fieldLabels.get(field.key);
    if (known !== undefined) return known;
    const label = this.#fields.add(field);
    this.#fieldLabels.set(field.key, label);
    return label;
  }

  secretsIn = (labels: Labels): Secret[] => this.#secrets.in(labels);
  targetsIn = (labels: Labels): Address[] => this.#targets.in(labels);
  fieldsIn = (labels: Labels): OpenField[] => this.#fields.in(labels);
  lambdasIn = (labels: Labels): string[] => this.#lambdas.in(labels);

  held = (labels: Labels): Labels => (labels & this.#secrets.mask) << (5n * width);
  // toString and serialisation write all fields
  written = (labels: Labels): Labels => labels | ((labels & this.#holders.mask) >> (5n * width));
  // file opened or method looked up: the name becomes the secret
  read = (labels: Labels): Labels => labels | ((labels & this.#names.mask) << width);
  // isHost: accept a name without `https://`
  aim = (labels: Labels, isHost: boolean): Labels =>
    labels | ((labels & (isHost ? this.#texts.mask : this.#webTexts)) << width);
  asText = (labels: Labels): Labels =>
    (labels & ~(this.#targets.mask | connection)) | ((labels & this.#targets.mask) >> width);
  withoutSecrets = (labels: Labels): Labels =>
    labels & ~(this.#secrets.mask | this.#names.mask | this.#holders.mask);
}
