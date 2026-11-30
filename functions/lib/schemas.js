const { z } = require('zod');

const waitlistSchema = z.object({
  email: z.string().email().max(320),
  name: z.string().max(200).optional().default(''),
  city: z.string().max(200).optional().default(''),
  address: z.string().max(500).optional().default(''),
  lang: z.enum(['et', 'en']).optional().default('et'),
});

const estateInquirySchema = z.object({
  name: z.string().min(1).max(200),
  email: z.string().email().max(320),
  phone: z.string().max(30).optional().default(''),
  additionalInfo: z.string().max(2000).optional().default(''),
  selectedRhythm: z.string().max(50).optional().default(''),
  lang: z.enum(['et', 'en']).optional().default('et'),
});

function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const errors = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`);
    return { ok: false, error: errors.join('; ') };
  }
  return { ok: true, data: result.data };
}

module.exports = {
  waitlistSchema,
  estateInquirySchema,
  validate,
};
