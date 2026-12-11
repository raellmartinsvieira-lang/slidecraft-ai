/**
 * SlideCraft AI — Servidor de Pagamentos Mercado Pago (PIX + Checkout Pro + Webhook)
 * 
 * Como rodar:
 * 1. npm init -y
 * 2. npm install express cors mercadopago dotenv
 * 3. Crie um arquivo .env com:
 *    MP_ACCESS_TOKEN=SEU_ACCESS_TOKEN_DE_PRODUCAO_DO_MERCADO_PAGO
 *    PORT=3001
 * 4. node mercadopago-server.js
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const { MercadoPagoConfig, Payment, Preference } = require('mercadopago');

const app = express();
app.use(cors());
app.use(express.json());

// Inicializa o SDK oficial v2 do Mercado Pago com seu Access Token seguro
const mpClient = new MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN || 'COLE_SEU_ACCESS_TOKEN_AQUI',
  options: { timeout: 5000 }
});

const paymentApi = new Payment(mpClient);
const preferenceApi = new Preference(mpClient);

// 1. GERAR PAGAMENTO PIX INSTANTÂNEO (MENOR TAXA: 0,99%)
app.post('/api/mp/create-pix', async (req, res) => {
  try {
    const { amount = 29.90, description = 'SlideCraft AI PRO', email, name } = req.body;
    const firstName = (name || 'Cliente').split(' ')[0];
    const idempotencyKey = crypto.randomUUID();

    const result = await paymentApi.create({
      body: {
        transaction_amount: Number(amount),
        description,
        payment_method_id: 'pix',
        payer: {
          email: email || 'cliente@slidecraftai.com.br',
          first_name: firstName
        }
      },
      requestOptions: { idempotencyKey }
    });

    const txData = result.point_of_interaction?.transaction_data || {};

    return res.json({
      paymentId: result.id,
      status: result.status,
      qrCode: txData.qr_code,
      qrCodeBase64: txData.qr_code_base64,
      ticketUrl: txData.ticket_url
    });
  } catch (error) {
    console.error('Erro ao criar PIX Mercado Pago:', error);
    return res.status(500).json({ error: 'Falha ao gerar PIX no Mercado Pago' });
  }
});

// 2. GERAR LINK CHECKOUT PRO (CARTÃO DE CRÉDITO, DÉBITO E SALDO MP)
app.post('/api/mp/create-preference', async (req, res) => {
  try {
    const { title = 'SlideCraft AI — Plano PRO Mensal', price = 29.90, email } = req.body;

    const preference = await preferenceApi.create({
      body: {
        items: [
          {
            id: 'slidecraft_pro_mensal',
            title,
            quantity: 1,
            currency_id: 'BRL',
            unit_price: Number(price)
          }
        ],
        payer: { email },
        back_urls: {
          success: 'https://seusite.com.br/?pagamento=aprovado',
          failure: 'https://seusite.com.br/?pagamento=falhou',
          pending: 'https://seusite.com.br/?pagamento=pendente'
        },
        auto_return: 'approved'
      }
    });

    return res.json({
      preferenceId: preference.id,
      initPoint: preference.init_point
    });
  } catch (error) {
    console.error('Erro ao criar Checkout Pro:', error);
    return res.status(500).json({ error: 'Falha ao criar Checkout Pro' });
  }
});

// 3. CONSULTAR STATUS DO PAGAMENTO (POLLING EM TEMPO REAL)
app.get('/api/mp/status/:id', async (req, res) => {
  try {
    const payment = await paymentApi.get({ id: req.params.id });
    return res.json({
      paymentId: payment.id,
      status: payment.status, // 'pending' | 'approved' | 'rejected'
      statusDetail: payment.status_detail
    });
  } catch (error) {
    return res.status(404).json({ error: 'Pagamento não encontrado' });
  }
});

// 4. WEBHOOK OFICIAL DO MERCADO PAGO (CONFIRMAÇÃO AUTOMÁTICA NO BANCO)
app.post('/api/mp/webhook', async (req, res) => {
  try {
    const paymentId = req.body?.data?.id || req.query['data.id'];
    if (paymentId) {
      const payment = await paymentApi.get({ id: paymentId });
      if (payment.status === 'approved') {
        console.log(`✅ Assinatura PRO aprovada para: ${payment.payer?.email} (ID ${payment.id})`);
        // Aqui você atualiza o plano do usuário para 'pro' no seu banco (Supabase / PostgreSQL)
      }
    }
    return res.sendStatus(200);
  } catch (error) {
    console.error('Erro no Webhook Mercado Pago:', error);
    return res.sendStatus(200);
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`🚀 Servidor Mercado Pago do SlideCraft AI rodando na porta ${PORT}`);
});