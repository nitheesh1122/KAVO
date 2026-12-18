import { BUDGET_CATEGORIES, SEVERITY_LABELS } from '@kavo/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

/**
 * §5.7 `budgets` — a standing monthly limit per category (decision 17). Month
 * views are projections over transactions. `lastSeverity` keeps the last D5
 * label so a low-confidence or unavailable rating shows it as stale instead of
 * guessing (plan §2 D5).
 */
const budgetSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: String, enum: BUDGET_CATEGORIES, required: true },
    limitMinor: {
      type: Number,
      required: true,
      validate: {
        validator: (n: number) => Number.isSafeInteger(n) && n > 0,
        message: 'limitMinor must be positive integer paise',
      },
    },
    period: { type: String, enum: ['monthly'], required: true, default: 'monthly' },
    isActive: { type: Boolean, required: true, default: true },
    lastSeverity: {
      type: new Schema(
        {
          label: { type: String, enum: SEVERITY_LABELS, required: true },
          willExceed: { type: Boolean, required: true },
          confidence: { type: Number, required: true },
          year: { type: Number, required: true },
          month: { type: Number, required: true },
          at: { type: Date, required: true },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true, strict: 'throw' },
);

budgetSchema.index({ userId: 1, category: 1 }, { unique: true });

export type BudgetAttrs = InferSchemaType<typeof budgetSchema>;
export const Budget = model('Budget', budgetSchema);
