import React, { useState } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Colors, Spacing, Typography } from '../../constants/theme';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleReset() {
    if (!email) return;
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    setLoading(false);
    if (error) Alert.alert('Error', error.message);
    else setSent(true);
  }

  if (sent) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Check your inbox</Text>
        <Text style={styles.body}>
          We sent a password reset link to {email}. Click the link to set a new password.
        </Text>
        <Button title="Back to sign in" onPress={() => router.replace('/(auth)/login')} style={{ marginTop: Spacing.xl }} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Reset password</Text>
      <Text style={styles.body}>Enter your email and we'll send you a reset link.</Text>
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        style={{ marginTop: Spacing.md }}
      />
      <Button title="Send reset link" onPress={handleReset} loading={loading} style={{ marginTop: Spacing.md }} />
      <Button title="Back" onPress={() => router.back()} variant="ghost" style={{ marginTop: Spacing.sm }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg, padding: Spacing.lg, paddingTop: 80 },
  title: { ...Typography.h2, marginBottom: 8 },
  body: { ...Typography.body, color: Colors.textSecondary, lineHeight: 22 },
});
